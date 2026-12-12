package render

// selection_test.go（TS sceneSelection 语义的 Go 面）：镜头飞行时长/缓动/让位、找人命中。

import (
	"math"
	"testing"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

func newSelectionScene(t *testing.T) *Scene {
	t.Helper()
	frame := sim.TileFrame{Cols: 8, Rows: 8}
	shape := sim.ShapeMap(frame, 7)
	terrain := sim.BuildTerrain(frame, shape.Inside, 7, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 7)
	tiles := sim.BuildTileMap(frame, terrain, covers)
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	t.Cleanup(scene.Dispose)
	scene.setRect(0, 0, 800, 500)
	return scene
}

// TestCameraFly 飞行时长 = min(0.3 + 距离×0.02, 0.8)，缓入缓出，到点自清；手动接管即让位。
func TestCameraFly(t *testing.T) {
	scene := newSelectionScene(t)

	// 近处一段：时长 = 0.3 + 距离×0.02（起点 = 当前镜头目标）
	fromX, fromZ := scene.rig.targetPoint()
	dist := math.Hypot(10-fromX, 0-fromZ)
	scene.flyToPoint(10, 0)
	if scene.fly == nil {
		t.Fatal("fly 未建立")
	}
	if math.Abs(scene.fly.duration-(0.3+dist*0.02)) > 1e-9 {
		t.Errorf("时长 %v ≠ %v", scene.fly.duration, 0.3+dist*0.02)
	}
	// 半程：smoothstep(0.5)=0.5 → 走到两点正中
	scene.advanceFly(scene.fly.duration / 2)
	x, z := scene.rig.targetPoint()
	if math.Abs(x-(fromX+(10-fromX)/2)) > 1e-6 || math.Abs(z-(fromZ+(0-fromZ)/2)) > 1e-6 {
		t.Errorf("半程 (%v,%v) ≠ 正中", x, z)
	}
	// 走完自清、到点
	scene.advanceFly(scene.fly.duration)
	x, z = scene.rig.targetPoint()
	if math.Abs(x-10) > 1e-6 || math.Abs(z) > 1e-6 {
		t.Errorf("终点 (%v,%v) ≠ (10,0)", x, z)
	}
	if scene.fly != nil {
		t.Error("到点后 fly 未清")
	}
	// 远距封顶 0.8s
	scene.flyToPoint(1000, 0)
	if math.Abs(scene.fly.duration-0.8) > 1e-9 {
		t.Errorf("远距时长 %v ≠ 0.8 封顶", scene.fly.duration)
	}
	// 手动接管：让位
	scene.CancelFly()
	if scene.fly != nil {
		t.Error("CancelFly 未清")
	}
	// 让位后 advance 不动镜头
	before, _ := scene.rig.targetPoint()
	scene.advanceFly(0.5)
	after, _ := scene.rig.targetPoint()
	if after != before {
		t.Errorf("让位后镜头还动：%v → %v", before, after)
	}
}

// TestVillagerPick 找人命中：18px 内最近的可见者；hidden/gone 不算；同距取小 id。
func TestVillagerPick(t *testing.T) {
	scene := newSelectionScene(t)

	scene.walkers = []*villagerWalker{
		{villager: sim.Villager{ID: 7}, x: 0, z: 0, mode: walkerIdle},
		{villager: sim.Villager{ID: 3}, x: 0, z: 0, mode: walkerIdle}, // 与 7 同点：同距取小 id
		{villager: sim.Villager{ID: 9}, x: 0, z: 0, mode: walkerHidden},
	}
	// 屏幕上的 (0,0,0) 投影点
	sx, sy := scene.rig.anchorAt(0, 0, 0, scene.rectX, scene.rectY, scene.rectWidth, scene.rectHeight)
	got := scene.VillagerAtScreenPoint(sx, sy)
	if got == nil || *got != 3 {
		t.Errorf("命中 %v，期望 3（同点小 id 优先）", got)
	}
	// hidden 的 9 不参与；远处没中
	got = scene.VillagerAtScreenPoint(sx+100, sy+100)
	if got != nil {
		t.Errorf("远处不该命中：%v", *got)
	}
	// 人圈：选中 hidden 的人时不出圈
	id := 9
	scene.SetSelectedVillager(&id)
	ring, _ := scene.buildOutlines()
	if len(ring) != 0 {
		t.Errorf("hidden 的人不该出人圈：%d 顶点", len(ring))
	}
	id = 7
	scene.SetSelectedVillager(&id)
	ring, _ = scene.buildOutlines()
	if len(ring) == 0 {
		t.Error("选中可见人该出人圈")
	}
}

// TestViewYawAndHoverSync 旋转即时同步砍树视角方位、指针离开清悬停（TS scenePointer
// onPointerMove 的 applyViewYaw / onPointerLeave 的 clearHover）——两者都无截图可照，钉行为。
func TestViewYawAndHoverSync(t *testing.T) {
	scene := newSelectionScene(t)

	// 旋转后同步：viewYaw 立即等于相机方位角（暂停中旋转也要跟，不等 Advance）
	scene.rig.rotate(30, 10)
	scene.ApplyViewYaw()
	if scene.viewYaw != scene.rig.azimuth {
		t.Fatalf("viewYaw = %v，期望跟方位角 %v", scene.viewYaw, scene.rig.azimuth)
	}

	// 悬停：放上 → 清掉（指针离开画布）
	coord := sim.TileCoord{Col: 3, Row: 3}
	scene.SetHover(&coord)
	if scene.hover == nil || *scene.hover != coord {
		t.Fatalf("悬停没记上：%v", scene.hover)
	}
	scene.SetHover(nil)
	if scene.hover != nil {
		t.Fatalf("离开后悬停还在：%v", *scene.hover)
	}
}

// TestClickAtPlacing 放置模式点击一律不选格选人（TS onPointerUp 的 isPlacing
// 分支落子后无条件 return）：落子被拒 / 点空都不许穿透到选择——曾经的缺口
// 是被拒后掉进选格分支，放置中弹出地块卡（5.6-3 对账查出）。
func TestClickAtPlacing(t *testing.T) {
	frame := sim.TileFrame{Cols: 8, Rows: 8}
	shape := sim.ShapeMap(frame, 7)
	terrain := sim.BuildTerrain(frame, shape.Inside, 7, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 7)
	tiles := sim.BuildTileMap(frame, terrain, covers)
	placed, selected, picked := 0, 0, 0
	scene, err := newScene(game.SceneOptions{
		Grid:  &shape,
		Tiles: tiles,
		OnPlace: func(sim.TileCoord) bool {
			placed++
			return false // 被拒：缺口就出在这条路上
		},
		OnTileClick:     func(*sim.TileCoord) { selected++ },
		OnVillagerClick: func(int) { picked++ },
	})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	t.Cleanup(scene.Dispose)
	scene.setRect(0, 0, 800, 500)
	scene.SetTiles(tiles) // 拾取读的是 SetTiles 注入的图，不是 opts.Tiles（漏了就全拾空）

	// 找一个落在图内的屏幕点（默认相机视角别写死坐标）
	hitX, hitY := 0.0, 0.0
	found := false
	for y := 25.0; y < 500 && !found; y += 25 {
		for x := 25.0; x < 800 && !found; x += 25 {
			if scene.TileAtScreenPoint(x, y) != nil {
				hitX, hitY, found = x, y, true
			}
		}
	}
	if !found {
		t.Fatal("画布上找不到落图的点")
	}

	scene.SetBuildMode(&game.BuildMode{Building: "base-camp", CanPlace: func(sim.TileCoord) bool { return true }})
	scene.ClickAt(hitX, hitY) // 图内一格：尝试落子（被拒）
	if placed != 1 || selected != 0 || picked != 0 {
		t.Fatalf("放置中落子被拒后穿透了选择：placed=%d selected=%d picked=%d", placed, selected, picked)
	}
	scene.ClickAt(0, 0) // 角落（多半图外）：点空也不选
	if selected != 0 || picked != 0 {
		t.Fatalf("放置中点空穿透了选择：selected=%d picked=%d", selected, picked)
	}

	scene.SetBuildMode(nil) // 退出放置：点击回到选择
	scene.ClickAt(hitX, hitY)
	if selected != 1 || placed != 1 {
		t.Fatalf("退出放置后点击没走选择：placed=%d selected=%d", placed, selected)
	}
}
