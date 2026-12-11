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
