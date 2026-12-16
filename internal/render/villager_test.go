package render

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

var (
	villagerOnce  sync.Once
	villagerCache *villagerAssets
)

// loadVillagerTest 装载 villager.json + 全套件 GLB（跨用例缓存：全包只装载一次）。
func loadVillagerTest(t *testing.T) *villagerAssets {
	t.Helper()
	villagerOnce.Do(func() { villagerCache = loadVillagerTestUncached(t) })
	return villagerCache
}

func loadVillagerTestUncached(t *testing.T) *villagerAssets {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(modelsDir, "villager.json"))
	if err != nil {
		t.Fatalf("读 villager.json：%v", err)
	}
	var index assets.VillagerIndex
	if err := assets.DecodeJSON("villager.json", raw, &index); err != nil {
		t.Fatalf("解析 villager.json：%v", err)
	}
	SetVillagerKit(&index)
	glbs := map[string]*assets.GLB{}
	for _, ref := range index.Files() {
		if _, ok := glbs[ref.File]; ok {
			continue
		}
		data, err := os.ReadFile(filepath.Join(modelsDir, ref.File))
		if err != nil {
			t.Fatalf("读 %s：%v", ref.File, err)
		}
		glb, err := assets.LoadGLB(ref.File, data, assets.FileRef{})
		if err != nil {
			t.Fatalf("加载 %s：%v", ref.File, err)
		}
		glbs[ref.File] = glb
	}
	assembled, err := buildVillagerAssets(&index, glbs)
	if err != nil {
		t.Fatalf("村民套件构建：%v", err)
	}
	return assembled
}

// TestVillagerRecipes 配方与头像色对拍 TS 原样输出（256 种子逐字段）。
func TestVillagerRecipes(t *testing.T) {
	loadVillagerTest(t)

	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "models", "villager-recipes.json"))
	if err != nil {
		t.Fatalf("读 villager-recipes.json：%v", err)
	}
	var golden struct {
		Entries []struct {
			Seed   uint32          `json:"seed"`
			Recipe json.RawMessage `json:"recipe"`
			Swatch struct {
				Skin     string  `json:"skin"`
				Hair     string  `json:"hair"`
				HairKind string  `json:"hairKind"`
				Shirt    string  `json:"shirt"`
				Coat     string  `json:"coat"`
				Hat      string  `json:"hat"`
				HatColor *string `json:"hatColor"`
				Trim     string  `json:"trim"`
				Blush    string  `json:"blush"`
				Girth    float64 `json:"girth"`
			} `json:"swatch"`
		} `json:"entries"`
	}
	if err := json.Unmarshal(raw, &golden); err != nil {
		t.Fatalf("解析 golden：%v", err)
	}
	if len(golden.Entries) != 256 {
		t.Fatalf("golden 条目 %d，期望 256", len(golden.Entries))
	}

	for _, entry := range golden.Entries {
		recipe := villagerRecipeOf(entry.Seed)
		if err := recipe.check(); err != nil {
			t.Fatalf("seed=%d：%v", entry.Seed, err)
		}
		// recipe 逐字段（golden 是 TS 字面量键序，按名取值比对）
		var want map[string]any
		if err := json.Unmarshal(entry.Recipe, &want); err != nil {
			t.Fatalf("seed=%d 配方解析：%v", entry.Seed, err)
		}
		got := map[string]any{
			"seed":      float64(recipe.Seed),
			"build":     recipe.Build,
			"skin":      float64(recipe.Skin),
			"hair":      recipe.Hair,
			"hairColor": float64(recipe.HairColor),
			"hat":       recipe.Hat,
			"hatColor":  float64(recipe.HatColor),
			"coat":      recipe.Coat,
			"shirt":     float64(recipe.Shirt),
			"pants":     float64(recipe.Pants),
			"foot":      recipe.Foot,
			"shoe":      float64(recipe.Shoe),
			"pack":      recipe.Pack,
		}
		for key, wantValue := range want {
			if got[key] != wantValue {
				t.Fatalf("seed=%d 配方 %s：%v，期望 %v", entry.Seed, key, got[key], wantValue)
			}
		}

		// swatch 逐字段
		swatch := VillagerSwatchOf(entry.Seed)
		hatColor := ""
		if swatch.HatColor != nil {
			hatColor = *swatch.HatColor
		}
		wantHatColor := ""
		if entry.Swatch.HatColor != nil {
			wantHatColor = *entry.Swatch.HatColor
		}
		if swatch.Skin != entry.Swatch.Skin || swatch.Hair != entry.Swatch.Hair ||
			swatch.HairKind != entry.Swatch.HairKind || swatch.Shirt != entry.Swatch.Shirt ||
			swatch.Coat != entry.Swatch.Coat || swatch.Hat != entry.Swatch.Hat ||
			hatColor != wantHatColor || swatch.Trim != entry.Swatch.Trim ||
			swatch.Blush != entry.Swatch.Blush || swatch.Girth != entry.Swatch.Girth {
			t.Fatalf("seed=%d swatch 不符：got=%+v hatColor=%q，want=%+v hatColor=%q",
				entry.Seed, swatch, hatColor, entry.Swatch, wantHatColor)
		}
	}
}

// TestVillagerSmoke 村民动画批冒烟：12 人站位圈 + 贴地影 + 走动（P4.5-2）。
// 分段计时（t.Logf）：每次跑完直接看时间花在哪，不再猜。
func TestVillagerSmoke(t *testing.T) {
	t0 := time.Now()
	frame := sim.GridFrame
	shape := sim.ShapeMap(frame, 42)
	terrain := sim.BuildTerrain(frame, shape.Inside, 42, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 42)
	tiles := sim.BuildTileMap(frame, terrain, covers)
	t.Logf("[计时] 地图生成 %v", time.Since(t0))
	host := NewHost()
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	host.scene = scene
	// 住址 = 地图中心格 + 六邻（视锥正中，截图直接拍到整群人）
	bounds := shape.ShapeBounds()
	center := sim.TileAt(bounds.Center.X, bounds.Center.Z)
	ring := sim.Neighbors(center.Col, center.Row)
	homes := append([]sim.TileCoord{center}, ring[:]...)
	homes = homes[:4]
	var villagers []sim.Villager
	id := 0
	for _, homeCoord := range homes {
		for i := 0; i < 3; i++ {
			villagers = append(villagers, sim.Villager{
				ID:   id, // 全局唯一 id（身份键；TS 世界里 id 就是唯一的）
				Name: "v",
				Seed: uint32(42 + id*7),
				Home: homeCoord,
			})
			id++
		}
	}
	t.Logf("住址：%+v", homes)
	// 空位圈：家门口六邻（新状态机没空位不挂人）
	rings := make([]sim.HomeSpotRing, 0, len(homes))
	for _, home := range homes {
		ring := sim.Neighbors(home.Col, home.Row)
		rings = append(rings, sim.HomeSpotRing{Home: home, Spots: ring[:]})
	}
	t.Setenv("TINY_TOWN_RENDER_NO_MSAA", "1") // 测试加速：软件光栅慢，MSAA 不影响正确性
	t1 := time.Now()
	scene.setTerrain(loadTerrainGolden(t))
	t.Logf("[计时] 地形色板 %v", time.Since(t1))
	t1 = time.Now()
	scene.setVillagerAssets(loadVillagerTest(t))
	t.Logf("[计时] 村民套件 %v", time.Since(t1))
	scene.SetVillagers(villagers, rings, true, nil)

	t1 = time.Now()
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return host.Node(cx)
	}, nsgotest.Size(600, 400))
	t.Logf("[计时] nsgotest 启动 %v", time.Since(t1))
	scene.rig.zoomTo(1.4) // 软件光栅的帧耗时随 zoom 涨（实测 2.2× 慢 2.6 帧秒），1.4 够目检（小人 ≈ 11px）
	scene.fade.show("spring", "spring", 0)
	t1 = time.Now()
	settleFrames(t, app, scene)
	t.Logf("[计时] 首3帧 %v", time.Since(t1))

	if scene.renderer == nil || scene.renderer.props == nil {
		t.Fatal("物件层批次未建")
	}
	// 管线异步编译：失败会永远静默不画，直接问错误
	select {
	case <-scene.renderer.villagerPipeline.Done():
		if err := scene.renderer.villagerPipeline.Err(); err != nil {
			t.Fatalf("villager 管线编译失败：%v", err)
		}
	default:
		t.Log("villager 管线还没编译完")
	}
	draws := scene.renderer.props.villagerDraws
	if len(draws) != len(villagers) {
		t.Fatalf("村民 draw %d，期望 %d", len(draws), len(villagers))
	}
	for i, draw := range draws {
		if draw.bodyFull == 0 || draw.shadowFull == 0 {
			t.Fatalf("村民 %d 段空：body=%d shadow=%d", i, draw.bodyFull, draw.shadowFull)
		}
	}
	// 走动验证：步进 8 个场景秒，人得挪窝 / 换姿（骨矩阵变了）
	before := scene.walkers[0].boneMatrices(scene.walkerClock)
	for step := 0; step < 80; step++ {
		scene.Advance(0.1, 0.1)
	}
	after := scene.walkers[0].boneMatrices(scene.walkerClock)
	moved := false
	for i := range before {
		if before[i] != after[i] {
			moved = true
			break
		}
	}
	if !moved {
		t.Fatal("村民 8 秒没动（走动状态机没跑？）")
	}
	walked := 0
	for _, walker := range scene.walkers {
		if walker.mode == walkerWalk {
			walked++
		}
	}
	t.Logf("村民 %d 人（%d 段）：%d 正在走", len(draws), len(draws)*2, walked)
	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	writeShot(t, "out/villagers.png", img)
}

// （已实证：探针用「手写矩阵」与「真实 boneMatrices」都渲染正常——
// nsgotest 软件 GPU 支持 uniform 矩阵数组动态索引，渲染链路无罪。）
