package render

// props_test.go：P4.3 物件层的 golden 对拍——
// testdata/golden/models/{trees,rocks,roads}.json 是 TS 原样输出（tools/export-gltf 生成），
// Go 侧移植后逐 float 对拍。判定口径沿用 spike/season/season_test.go：
// 树位置 0.05（套件 float32 近似容差）/ 四季色 0.06 / 风摆逐位 / 影 1e-6；
// 石 / 路是纯程序化 float64 几何，紧容差（trig 的 libm 末位差除外）。

import (
	"encoding/json"
	"image"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"sync"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

const modelsDir = "../../cmd/tiny-town/resources/models"

// loadNatureTest 从 resources/models/ 装载 nature 清单 + 树套件 GLB + 影圆盘 GLB
// （测试直读盘，不经 core 打包；对账由 P3.5 的 assets 测试覆盖）。
var (
	natureOnce  sync.Once
	natureCache *natureAssets
)

func loadNatureTest(t *testing.T) *natureAssets {
	t.Helper()
	natureOnce.Do(func() { natureCache = loadNatureTestUncached(t) })
	return natureCache
}

func loadNatureTestUncached(t *testing.T) *natureAssets {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(modelsDir, "nature.json"))
	if err != nil {
		t.Fatalf("读 nature.json：%v", err)
	}
	var n assets.NatureIndex
	if err := assets.DecodeJSON("nature.json", raw, &n); err != nil {
		t.Fatalf("解析 nature.json：%v", err)
	}
	glbs := map[string]*assets.GLB{}
	load := func(file string) {
		t.Helper()
		if _, ok := glbs[file]; ok {
			return
		}
		data, err := os.ReadFile(filepath.Join(modelsDir, file))
		if err != nil {
			t.Fatalf("读 %s：%v", file, err)
		}
		glb, err := assets.LoadGLB(file, data, assets.FileRef{})
		if err != nil {
			t.Fatalf("解析 %s：%v", file, err)
		}
		glbs[file] = glb
	}
	for _, kit := range n.Trees.Kits {
		load(kit.File)
	}
	for _, segments := range []int{n.Trees.Shadow.Segments, 8} {
		disc, ok := n.ShadowDiscs[strconv.Itoa(segments)]
		if !ok {
			t.Fatalf("nature.json 没有 %d 边的影圆盘", segments)
		}
		load(disc.File)
	}
	out, err := buildNatureAssets(&n, glbs)
	if err != nil {
		t.Fatalf("buildNatureAssets：%v", err)
	}
	return out
}

// treeGolden 是 testdata/golden/models/trees.json。
type treeGolden struct {
	Seasons            []string             `json:"seasons"`
	Items              []treeGoldenItem     `json:"items"`
	Positions          []float32            `json:"positions"`
	ColorsBySeason     map[string][]float32 `json:"colorsBySeason"`
	SwayFlex           []float32            `json:"swayFlex"`
	SwayPhase          []float32            `json:"swayPhase"`
	SwayAmp            []float32            `json:"swayAmp"`
	SwayRate           []float32            `json:"swayRate"`
	ShadowPositions    []float32            `json:"shadowPositions"`
	SnowItems          []treeGoldenItem     `json:"snowItems"`
	SnowColorsBySeason map[string][]float32 `json:"snowColorsBySeason"`
}

// treeGoldenItem 是一棵树的摆位与表现参数（tone 是 TS 的浮点值，装载后四舍五入）。
type treeGoldenItem struct {
	X         float64 `json:"x"`
	Z         float64 `json:"z"`
	Scale     float64 `json:"scale"`
	Yaw       float64 `json:"yaw"`
	Tone      float64 `json:"tone"`
	Variant   int     `json:"variant"`
	BendX     float64 `json:"bendX"`
	BendZ     float64 `json:"bendZ"`
	SwayPhase float64 `json:"swayPhase"`
	SwayAmp   float64 `json:"swayAmp"`
	SwayRate  float64 `json:"swayRate"`
	Snow      float64 `json:"snow"`
}

func (item treeGoldenItem) placement() sim.TreePlacement {
	tone := int(math.Floor(item.Tone + 0.5))
	return sim.TreePlacement{
		X: item.X, Z: item.Z, Scale: item.Scale, Yaw: item.Yaw,
		Tone: tone, Variant: item.Variant,
		BendX: item.BendX, BendZ: item.BendZ,
		SwayPhase: item.SwayPhase, SwayAmp: item.SwayAmp, SwayRate: item.SwayRate,
		Snow: item.Snow,
	}
}

func loadGolden(t *testing.T, name string, into any) {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "..", "testdata", "golden", "models", name))
	if err != nil {
		t.Fatalf("读 golden %s：%v", name, err)
	}
	if err := json.Unmarshal(raw, into); err != nil {
		t.Fatalf("解析 golden %s：%v", name, err)
	}
}

// TestTreeBatchMatchesGolden：套件重摆放 + 光照比 → 与 TS 的 buildTreeBatch / collectTreeColors 对拍。
func TestTreeBatchMatchesGolden(t *testing.T) {
	n := loadNatureTest(t)
	var golden treeGolden
	loadGolden(t, "trees.json", &golden)

	items := make([]sim.TreePlacement, len(golden.Items))
	for index, item := range golden.Items {
		items[index] = item.placement()
	}
	batch, err := n.buildTreeBatch(items)
	if err != nil {
		t.Fatalf("buildTreeBatch：%v", err)
	}

	if positionError := maxAbsDiff32(batch.Positions, golden.Positions); positionError > 0.05 {
		t.Errorf("位置偏差 %.4f > 0.05（套件近似容差）", positionError)
	} else {
		t.Logf("位置 ≤ %.4f（≈ %.2f px）", positionError, positionError*720/46)
	}
	for season, want := range golden.ColorsBySeason {
		got := batch.Colors[seasonIndex(n.seasons, season)]
		if colorError := maxAbsDiff32(got, want); colorError > 0.06 {
			t.Errorf("%s 季颜色偏差 %.4f > 0.06", season, colorError)
		} else {
			t.Logf("%s 季颜色 ≤ %.4f", season, colorError)
		}
	}
	// 柔度 / 相位 / 幅度 / 频率：套件与实例参数直接决定，逐位一致
	for name, pair := range map[string][2][]float32{
		"swayFlex":  {batch.Flex, golden.SwayFlex},
		"swayPhase": {batch.Phase, golden.SwayPhase},
		"swayAmp":   {batch.Amp, golden.SwayAmp},
		"swayRate":  {batch.Rate, golden.SwayRate},
	} {
		if diff := maxAbsDiff32(pair[0], pair[1]); diff != 0 {
			t.Errorf("%s 与 golden 不逐位一致：最大偏差 %g", name, diff)
		}
	}
	// 影：单位圆盘是烘进 GLB 的 float32，TS 那边是 float64 现算 cos/sin —— 差在最后一位 ulp
	if diff := maxAbsDiff32(batch.Shadow, golden.ShadowPositions); diff > 1e-6 {
		t.Errorf("影位置偏差 %g > 1e-6", diff)
	} else {
		t.Logf("影位置 ≤ %g（float32 圆盘的最后一位）", diff)
	}
	if len(golden.SnowItems) > 0 {
		snowItems := make([]sim.TreePlacement, len(golden.SnowItems))
		for index, item := range golden.SnowItems {
			snowItems[index] = item.placement()
		}
		snowBatch, err := n.buildTreeBatch(snowItems)
		if err != nil {
			t.Fatalf("buildTreeBatch(snow)：%v", err)
		}
		for season, want := range golden.SnowColorsBySeason {
			got := snowBatch.Colors[seasonIndex(n.seasons, season)]
			if colorError := maxAbsDiff32(got, want); colorError > 0.06 {
				t.Errorf("%s 季雪盖颜色偏差 %.4f > 0.06", season, colorError)
			} else {
				t.Logf("%s 季雪盖颜色 ≤ %.4f", season, colorError)
			}
		}
	}
}

func seasonIndex(seasons []string, want string) int {
	for index, season := range seasons {
		if season == want {
			return index
		}
	}
	return -1
}

// TestRockBatchMatchesGolden：pushRock + pushRockShadow 的移植对拍。
func TestRockBatchMatchesGolden(t *testing.T) {
	n := loadNatureTest(t)
	var golden struct {
		Placements      []sim.RockPlacement `json:"placements"`
		Positions       []float32           `json:"positions"`
		Colors          []float32           `json:"colors"`
		ShadowPositions []float32           `json:"shadowPositions"`
		SnowPositions   []float32           `json:"snowPositions"`
		SnowColors      []float32           `json:"snowColors"`
	}
	loadGolden(t, "rocks.json", &golden)

	batch := n.buildRockBatch(golden.Placements)
	// 纯程序化 float64 几何：只允许 trig 的 libm 末位差
	if diff := maxAbsDiff32(batch.Positions, golden.Positions); diff > 1e-5 {
		t.Errorf("石头位置偏差 %g > 1e-5", diff)
	} else {
		t.Logf("石头位置 ≤ %g", diff)
	}
	if diff := maxAbsDiff32(batch.Colors, golden.Colors); diff > 1e-5 {
		t.Errorf("石头颜色偏差 %g > 1e-5", diff)
	} else {
		t.Logf("石头颜色 ≤ %g", diff)
	}
	if diff := maxAbsDiff32(batch.Shadow, golden.ShadowPositions); diff > 1e-5 {
		t.Errorf("石影位置偏差 %g > 1e-5", diff)
	} else {
		t.Logf("石影位置 ≤ %g", diff)
	}
	if len(golden.SnowColors) > 0 {
		snows := make([]float64, len(golden.Placements))
		for i := range snows {
			snows[i] = 1
		}
		snowBatch := n.buildRockBatchWithSnow(golden.Placements, snows)
		if diff := maxAbsDiff32(snowBatch.Positions, golden.SnowPositions); diff > 1e-5 {
			t.Errorf("雪石位置偏差 %g > 1e-5", diff)
		}
		if diff := maxAbsDiff32(snowBatch.Colors, golden.SnowColors); diff > 1e-5 {
			t.Errorf("雪石颜色偏差 %g > 1e-5", diff)
		} else {
			t.Logf("雪石颜色 ≤ %g", diff)
		}
	}
}

// TestRoadBatchMatchesGolden：buildRoadBatch 的移植对拍（四种路网情形）。
func TestRoadBatchMatchesGolden(t *testing.T) {
	var golden struct {
		Cases []struct {
			Name      string          `json:"name"`
			Seed      uint32          `json:"seed"`
			Stone     bool            `json:"stone"`
			Roads     []sim.RoadLink  `json:"roads"`
			Yards     []sim.TileCoord `json:"yards"`
			Positions []float32       `json:"positions"`
			Colors    []float32       `json:"colors"`
		} `json:"cases"`
	}
	loadGolden(t, "roads.json", &golden)

	for _, c := range golden.Cases {
		batch := buildRoadBatch(c.Roads, c.Yards, c.Seed, c.Stone)
		if diff := maxAbsDiff32(batch.Positions, c.Positions); diff > 1e-5 {
			t.Errorf("[%s] 路位置偏差 %g > 1e-5", c.Name, diff)
		} else {
			t.Logf("[%s] 路位置 ≤ %g", c.Name, diff)
		}
		if diff := maxAbsDiff32(batch.Colors, c.Colors); diff > 1e-5 {
			t.Errorf("[%s] 路颜色偏差 %g > 1e-5", c.Name, diff)
		} else {
			t.Logf("[%s] 路颜色 ≤ %g", c.Name, diff)
		}
	}
}

// TestPropsRenderSmoke：物件层的 GPU 冒烟——真地图全套树 / 石 + 一段路，
// 画一帧不出错、批次成形（森林一个 batch：全部树一份缓冲、一次 Draw）。
func TestPropsRenderSmoke(t *testing.T) {
	frame := sim.GridFrame
	shape := sim.ShapeMap(frame, 42)
	terrain := sim.BuildTerrain(frame, shape.Inside, 42, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 42)
	tiles := sim.BuildTileMap(frame, terrain, covers)
	props := sim.BuildMapProps(terrain, 42, covers)

	host := NewHost()
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	host.scene = scene
	scene.setTerrain(loadTerrainGolden(t))
	scene.setNature(loadNatureTest(t))
	scene.SetProps(&props)
	// 一段两个院子之间的小路（经一格普通地，走完整的泥痕路径）
	scene.SetSites([]game.SiteOnIsland{
		{Coord: sim.TileCoord{Col: 3, Row: 5}, Building: "residence", Stage: "finished"},
		{Coord: sim.TileCoord{Col: 5, Row: 5}, Building: "residence", Stage: "finished"},
	})
	scene.SetRoads([]sim.RoadLink{
		{From: sim.TileCoord{Col: 3, Row: 5}, To: sim.TileCoord{Col: 4, Row: 5}},
		{From: sim.TileCoord{Col: 4, Row: 5}, To: sim.TileCoord{Col: 5, Row: 5}},
	})

	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return host.Node(cx)
	}, nsgotest.Size(800, 500))
	scene.fade.show("spring", "spring", 0)
	scene.sceneTime = 0.5 // 树摆 / 波光都有相位，非零时刻好看出不是静止帧
	settleFrames(t, app, scene)

	p := scene.renderer.props
	if p == nil {
		t.Fatal("物件层批次没成形")
	}
	if p.treeCount == 0 {
		t.Error("没有树（真地图应有大片森林）")
	}
	if p.roadCount == 0 || p.rockCount == 0 || p.treeShadowCount == 0 || p.rockShadowCount == 0 {
		t.Errorf("批次缺块：路 %d 石 %d 树影 %d 石影 %d", p.roadCount, p.rockCount, p.treeShadowCount, p.rockShadowCount)
	}
	// 森林一个 batch：全部树在同一份缓冲（顶点数 = 全部实例重摆放之和）
	if batch, err := scene.nature.buildTreeBatch(props.Trees); err != nil {
		t.Fatalf("buildTreeBatch：%v", err)
	} else if int(p.treeCount) != batch.Vertices() {
		t.Errorf("树批次顶点数 %d ≠ 全部实例 %d", p.treeCount, batch.Vertices())
	}
	t.Logf("物件层 draw 数 ≤ 5（树 %d 顶点、石 %d、路 %d、树影 %d、石影 %d）",
		p.treeCount, p.rockCount, p.roadCount, p.treeShadowCount, p.rockShadowCount)

	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	out := filepath.Join("out")
	if err := os.MkdirAll(out, 0o755); err != nil {
		t.Fatalf("建输出目录：%v", err)
	}
	file, err := os.Create(filepath.Join(out, "props-spring.png"))
	if err != nil {
		t.Fatalf("%s", err)
	}
	defer file.Close()
	if err := png.Encode(file, img); err != nil {
		t.Fatalf("写 png：%v", err)
	}
}

// loadBuildingsTest 从 resources/models/ 装载 building 清单 + 建筑 GLB（测试直读盘）。
var (
	buildingsOnce  sync.Once
	buildingsCache *buildingAssets
)

func loadBuildingsTest(t *testing.T) *buildingAssets {
	t.Helper()
	buildingsOnce.Do(func() { buildingsCache = loadBuildingsTestUncached(t) })
	return buildingsCache
}

func loadBuildingsTestUncached(t *testing.T) *buildingAssets {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(modelsDir, "building.json"))
	if err != nil {
		t.Fatalf("读 building.json：%v", err)
	}
	var index assets.BuildingsIndex
	if err := assets.DecodeJSON("building.json", raw, &index); err != nil {
		t.Fatalf("解析 building.json：%v", err)
	}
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
			t.Fatalf("解析 %s：%v", ref.File, err)
		}
		glbs[ref.File] = glb
	}
	out, err := buildBuildingAssets(&index, glbs)
	if err != nil {
		t.Fatalf("buildBuildingAssets：%v", err)
	}
	return out
}

// TestBuildingsRenderSmoke：全部建筑 × 三态都画得出来（验收「全部建筑可放」的渲染半边）。
// caravan-post 没有 construction 态 —— 一并验证 fallback 回夯土台。
func TestBuildingsRenderSmoke(t *testing.T) {
	frame := sim.GridFrame
	shape := sim.ShapeMap(frame, 42)
	terrain := sim.BuildTerrain(frame, shape.Inside, 42, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 42)
	tiles := sim.BuildTileMap(frame, terrain, covers)

	buildings := loadBuildingsTest(t)
	var sites []game.SiteOnIsland
	names := make([]string, 0, len(buildings.stages))
	for name := range buildings.stages {
		names = append(names, name)
	}
	sort.Strings(names)
	col, row := 4, 6
	for _, name := range names {
		for _, stage := range []string{"foundation", "construction", "finished"} {
			sites = append(sites, game.SiteOnIsland{
				Coord:    sim.TileCoord{Col: col, Row: row},
				Building: name,
				Stage:    stage,
			})
			col += 2
			if col > 30 {
				col, row = 4, row+2
			}
		}
	}

	host := NewHost()
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	host.scene = scene
	scene.setTerrain(loadTerrainGolden(t))
	scene.setNature(loadNatureTest(t))
	scene.setBuildings(buildings)
	scene.SetSites(sites)

	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return host.Node(cx)
	}, nsgotest.Size(800, 500))
	scene.rig.zoomTo(0.5) // 拉远拍全景：39 个工地尽量都进画面
	scene.fade.show("spring", "spring", 0)
	scene.sceneTime = 0
	settleFrames(t, app, scene)

	p := scene.renderer.props
	if p == nil {
		t.Fatal("物件层批次没成形")
	}
	if p.bodyCount == 0 || p.bodyShadowCount == 0 {
		t.Fatalf("建筑批次缺块：body %d 影 %d", p.bodyCount, p.bodyShadowCount)
	}
	// 69 个工地（23 座 × 三态，含 1 个 fallback 地基）的本体都在同一份缓冲
	t.Logf("建筑批次：body %d 顶点、影 %d 顶点（%d 个工地合并，含 caravan-post fallback）",
		p.bodyCount, p.bodyShadowCount, len(sites))
	// 火光系统通道：旗 / 火苗 / 光池 / 门光都要成形（P4.4-2）
	if p.flagCount == 0 || p.flameCount == 0 || p.glowCount == 0 || p.doorCount == 0 {
		t.Errorf("火光通道缺块：旗 %d 火苗 %d 光池 %d 门光 %d",
			p.flagCount, p.flameCount, p.glowCount, p.doorCount)
	}
	// P4.4-4：未建成本体（地基 / 骨架）进抖动批、烟柱逐串成形（smokehouse）
	if p.shakeCount == 0 {
		t.Error("抖动批次是空的（地基 / 骨架应该都在里面）")
	}
	if len(p.smokeDraws) == 0 {
		t.Error("没有烟柱（smokehouse 的烟没挂上）")
	}
	t.Logf("P4.4-4：抖动批 %d 顶点、烟柱 %d 串", p.shakeCount, len(p.smokeDraws))
	if scene.renderer != nil {
		t.Logf("全建筑三态场景帧统计：draw=%d tris=%d（%d 座工地）",
			scene.renderer.frameDraws, scene.renderer.frameTris, len(sites))
	}

	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	out := filepath.Join("out")
	if err := os.MkdirAll(out, 0o755); err != nil {
		t.Fatalf("建输出目录：%v", err)
	}
	writeShot(t, filepath.Join(out, "buildings-spring.png"), img)

	// 夜景：夜色 1 + 昼夜火焰色（TS FIRE_FLAME_TINT 的线性值）——门洞暖光 / 光池 / 火苗全亮
	scene.nightness = 1
	scene.flameTint = [3]float64{0.99924, 0.87632, 0.68607}
	settleFrames(t, app, scene)
	img, err = app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels（夜）：%v", err)
	}
	writeShot(t, filepath.Join(out, "buildings-night.png"), img)
}

// TestBuildRigRenderSmoke：施工骨架的场景截图（P9.2 收尾验收）——
// 三座施工中的工地（不同进度：起步 / 中段 / 落成前）+ 一座等人到岗的静态地基对照，
// 骨架按进度姿态合批（抖动批），截图目检骨架可见性 / 揭开线 / 影子贴地。
func TestBuildRigRenderSmoke(t *testing.T) {
	frame := sim.GridFrame
	shape := sim.ShapeMap(frame, 42)
	terrain := sim.BuildTerrain(frame, shape.Inside, 42, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 42)
	tiles := sim.BuildTileMap(frame, terrain, covers)

	buildings := loadBuildingsTest(t)
	sites := []game.SiteOnIsland{
		{Coord: sim.TileCoord{Col: 6, Row: 8}, Building: "base-camp", Stage: "construction", Working: true, Progress: 0.15},
		{Coord: sim.TileCoord{Col: 12, Row: 8}, Building: "lumber-camp", Stage: "construction", Working: true, Progress: 0.45},
		{Coord: sim.TileCoord{Col: 18, Row: 8}, Building: "warehouse", Stage: "construction", Working: true, Progress: 0.8},
		{Coord: sim.TileCoord{Col: 24, Row: 8}, Building: "sawmill", Stage: "construction", Working: false, Progress: 0},
	}

	host := NewHost()
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	host.scene = scene
	scene.setTerrain(loadTerrainGolden(t))
	scene.setNature(loadNatureTest(t))
	scene.setBuildings(buildings)
	scene.SetSites(sites)

	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return host.Node(cx)
	}, nsgotest.Size(800, 500))
	center := sim.TileCenter(15, 8)
	scene.rig.moveTo(center.X, center.Z)
	scene.rig.zoomTo(0.8)
	scene.fade.show("spring", "spring", 0)
	scene.sceneTime = 0
	settleFrames(t, app, scene)

	p := scene.renderer.props
	if p == nil {
		t.Fatal("物件层批次没成形")
	}
	// 三座动工工地的骨架 + 一座静态地基都进抖动批
	if p.shakeCount == 0 {
		t.Error("抖动批次是空的（施工骨架 / 静态地基应该都在里面）")
	}
	// 影子贴地：骨架的影通道在影批
	if p.bodyShadowCount == 0 {
		t.Error("影批是空的（施工骨架的影应该贴地）")
	}
	t.Logf("施工骨架批次：shake %d 顶点、影 %d 顶点（4 座工地：3 施工 + 1 等人到岗）",
		p.shakeCount, p.bodyShadowCount)
	if scene.renderer != nil {
		t.Logf("施工骨架场景帧统计：draw=%d tris=%d", scene.renderer.frameDraws, scene.renderer.frameTris)
	}

	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	out := filepath.Join("out")
	if err := os.MkdirAll(out, 0o755); err != nil {
		t.Fatalf("建输出目录：%v", err)
	}
	writeShot(t, filepath.Join(out, "build-rig.png"), img)

	// P9.3 素材层近景：zoom≥0.96（LOD 全开）拍草叶花头与地表细节
	scene.rig.moveTo(center.X, center.Z)
	scene.rig.zoomTo(1.0)
	settleFrames(t, app, scene)
	img, err = app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels（近景）：%v", err)
	}
	writeShot(t, filepath.Join(out, "terrain-layer-close.png"), img)
}

// writeShot 落一张截图。
func writeShot(t *testing.T, path string, img image.Image) {
	t.Helper()
	file, err := os.Create(path)
	if err != nil {
		t.Fatalf("%s", err)
	}
	defer file.Close()
	if err := png.Encode(file, img); err != nil {
		t.Fatalf("写 png：%v", err)
	}
}

// TestPlacementGhostSmoke：放置虚影（P4.4-3）——能落绿 / 不能落红，
// 摆在 selected 格、朝向随格子（拾取归 4.7，这里直接喂 selected）。
func TestPlacementGhostSmoke(t *testing.T) {
	frame := sim.GridFrame
	shape := sim.ShapeMap(frame, 42)
	terrain := sim.BuildTerrain(frame, shape.Inside, 42, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 42)
	tiles := sim.BuildTileMap(frame, terrain, covers)

	host := NewHost()
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	host.scene = scene
	scene.setTerrain(loadTerrainGolden(t))
	scene.setNature(loadNatureTest(t))
	scene.setBuildings(loadBuildingsTest(t))

	okTile := sim.TileCoord{Col: 15, Row: 15}
	blockedTile := sim.TileCoord{Col: 16, Row: 16}
	scene.SetBuildMode(&game.BuildMode{
		Building: "residence",
		CanPlace: func(coord sim.TileCoord) bool { return coord == okTile },
	})

	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return host.Node(cx)
	}, nsgotest.Size(800, 500))
	scene.fade.show("spring", "spring", 0)
	scene.sceneTime = 0

	// 能落的格：绿虚影——虚影跟**悬停格**（不跟 selected：P4.7 换锚的回归钉）
	scene.SetSelected(&blockedTile) // 选中格故意放另一边：虚影不该跟它
	scene.SetHover(&okTile)
	settleFrames(t, app, scene)
	if !scene.renderer.ghostVisible {
		t.Fatal("虚影没显示")
	}
	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	writeShot(t, filepath.Join("out", "ghost-ok.png"), img)

	// 不能落的格：红虚影
	scene.SetHover(&blockedTile)
	settleFrames(t, app, scene)
	tint := scene.renderer.ghostTint
	if !(tint[0] > tint[1]) {
		t.Errorf("虚影 tint 不是红档：rgb=(%.2f, %.2f, %.2f)", tint[0], tint[1], tint[2])
	}
	img, err = app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels（红）：%v", err)
	}
	writeShot(t, filepath.Join("out", "ghost-blocked.png"), img)

	// 悬停出图：虚影收起（TS scenePointer 的 clearHover 同款）
	scene.SetHover(nil)
	settleFrames(t, app, scene)
	if scene.renderer.ghostVisible {
		t.Error("悬停出图后虚影还在")
	}

	// 退出放置模式：虚影消失
	scene.SetBuildMode(nil)
	scene.SetHover(&okTile)
	settleFrames(t, app, scene)
	if scene.renderer.ghostVisible {
		t.Error("退出放置模式后虚影还在")
	}
}

// TestFreshSceneIsPlainMap：新开局的场景只有地图本身——没有建筑 / 村民 / 路网 / 虚影。
// P4 的 showcase 展示层（装饰摆件）已在 P5 前删除；这条防止摆件/兜底数据悄悄回来。
func TestFreshSceneIsPlainMap(t *testing.T) {
	frame := sim.GridFrame
	shape := sim.ShapeMap(frame, 42)
	terrain := sim.BuildTerrain(frame, shape.Inside, 42, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 42)
	tiles := sim.BuildTileMap(frame, terrain, covers)
	props := sim.BuildMapProps(terrain, 42, covers)

	host := NewHost()
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	host.scene = scene
	scene.setTerrain(loadTerrainGolden(t))
	scene.setNature(loadNatureTest(t))
	scene.setBuildings(loadBuildingsTest(t))
	scene.setVillagerAssets(loadVillagerTest(t))
	scene.SetProps(&props)
	scene.SetSites(nil)
	scene.SetVillagers(nil, nil, false, nil)

	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return host.Node(cx)
	}, nsgotest.Size(800, 500))
	scene.fade.show("spring", "spring", 0)
	settleFrames(t, app, scene)

	p := scene.renderer.props
	if p == nil {
		t.Fatal("物件层批次没成形（地图本身应该有树/石）")
	}
	if p.treeCount == 0 {
		t.Error("树上没有顶点：空地图也得有林子")
	}
	if p.bodyCount != 0 || p.shakeCount != 0 {
		t.Errorf("新开局不该有建筑：body %d / shake %d", p.bodyCount, p.shakeCount)
	}
	if len(p.villagerDraws) != 0 {
		t.Errorf("新开局不该有村民：%d 个 draw", len(p.villagerDraws))
	}
	if p.roadCount != 0 {
		t.Errorf("新开局不该有路：%d 顶点", p.roadCount)
	}
	if scene.renderer.ghostVisible {
		t.Error("新开局不该有放置虚影")
	}

	img, err := app.GPUReadPixels("id:scene-gpu")
	if err != nil {
		t.Fatalf("GPUReadPixels：%v", err)
	}
	writeShot(t, filepath.Join("out", "plain-map.png"), img)
}

func TestDepositBatchMatchesGolden(t *testing.T) {
	n := loadNatureTest(t)
	var golden struct {
		Placements      []sim.DepositPlacement `json:"placements"`
		Positions       []float32              `json:"positions"`
		Colors          []float32              `json:"colors"`
		ShadowPositions []float32              `json:"shadowPositions"`
		SnowColors      []float32              `json:"snowColors"`
	}
	loadGolden(t, "deposits.json", &golden)
	batch := n.buildDepositBatch(golden.Placements, nil)
	if diff := maxAbsDiff32(batch.Positions, golden.Positions); diff > 1e-5 {
		t.Errorf("矿点位置偏差 %g > 1e-5", diff)
	}
	if diff := maxAbsDiff32(batch.Colors, golden.Colors); diff > 1e-5 {
		t.Errorf("矿点颜色偏差 %g > 1e-5", diff)
	} else {
		t.Logf("矿点颜色 ≤ %g", diff)
	}
	if diff := maxAbsDiff32(batch.Shadow, golden.ShadowPositions); diff > 1e-5 {
		t.Errorf("矿点影偏差 %g > 1e-5", diff)
	}
	snows := make([]float64, len(golden.Placements))
	for i := range snows {
		snows[i] = 1
	}
	snowBatch := n.buildDepositBatch(golden.Placements, snows)
	if diff := maxAbsDiff32(snowBatch.Colors, golden.SnowColors); diff > 1e-5 {
		t.Errorf("雪盖矿点颜色偏差 %g > 1e-5", diff)
	} else {
		t.Logf("雪盖矿点颜色 ≤ %g", diff)
	}
}
