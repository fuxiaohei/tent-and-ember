package render

// ground_test.go：地面层构建件（填充色 / 网格线 / 湖面参数打包）+ 场景装配冒烟。

import (
	"testing"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

// TestFillColorsAndLines：填充色 = colorOf × 微噪 × 18 顶点、线层 y / 配对、湖面参数打包长度。
func TestFillColorsAndLines(t *testing.T) {
	golden := loadTerrainGolden(t)
	palette := newTerrainPalette(golden)

	frame := sim.TileFrame{Cols: 8, Rows: 8}
	shape := sim.ShapeMap(frame, 7)
	terrain := sim.BuildTerrain(frame, shape.Inside, 7, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 7)
	tiles := sim.BuildTileMap(frame, terrain, covers)
	terrainOf := func(coord sim.TileCoord) sim.Terrain {
		if info, ok := tiles.Get(coord); ok {
			return info.Terrain
		}
		return sim.TerrainFlat
	}

	fill := fillColorsFunc(palette, terrainOf, shape.Cells, 7)
	colors := fill(sim.DefaultSeason)
	if len(colors) != len(shape.Cells)*sim.HexFillVertices*3 {
		t.Fatalf("填充色长度 %d ≠ %d", len(colors), len(shape.Cells)*sim.HexFillVertices*3)
	}
	// 每格 18 顶点同色 = colorOf × groundJitter
	for index, cell := range shape.Cells {
		want := palette.colorOf(terrainOf(cell), cell.Col, cell.Row, 7, sim.DefaultSeason)
		jitter := groundJitter(cell.Col, cell.Row, 7)
		got := colors[index*sim.HexFillVertices*3:]
		for vertex := 0; vertex < sim.HexFillVertices; vertex++ {
			for channel := 0; channel < 3; channel++ {
				if diff := absFloat(float64(got[vertex*3+channel]) - want[channel]*jitter); diff > 1e-6 {
					t.Fatalf("格 (%d,%d) 顶点 %d 通道 %d 偏差 %.2e", cell.Col, cell.Row, vertex, channel, diff)
				}
			}
		}
	}

	// 线段表（每条边 4 个数）→ 屏幕 1px 面带（每段 6 顶点 × pos/dir/side），y = lineLayerY
	segments := sim.BuildEdgeSegments(frame.Cols, frame.Rows, shape.InsideLookup())
	positions := lineQuads(segments.Inner)
	if len(positions) != len(segments.Inner)/4*6*7 {
		t.Fatalf("线顶点数 %d ≠ %d", len(positions), len(segments.Inner)/4*6*7)
	}
	for index := 1; index < len(positions); index += 7 {
		if positions[index] != lineLayerY {
			t.Fatalf("线 y %v ≠ %v", positions[index], lineLayerY)
		}
	}

	// 湖面参数打包：16B/顶点（相位 / 频率 × 2）
	water := []sim.TileCoord{}
	for _, cell := range shape.Cells {
		if sim.IsWaterTerrain(terrainOf(cell)) {
			water = append(water, cell)
		}
	}
	attrs := packLakeAttrs(water, 7, terrainOf)
	if len(attrs) != len(water)*sim.HexFillVertices*4 {
		t.Fatalf("湖面参数长度 %d ≠ %d", len(attrs), len(water)*sim.HexFillVertices*4)
	}
}

// TestSceneGroundAssembly：真实地图装配（land / water 分流、fade 起在春季）。
func TestSceneGroundAssembly(t *testing.T) {
	golden := loadTerrainGolden(t)
	frame := sim.TileFrame{Cols: 8, Rows: 8}
	shape := sim.ShapeMap(frame, 7)
	terrain := sim.BuildTerrain(frame, shape.Inside, 7, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 7)
	tiles := sim.BuildTileMap(frame, terrain, covers)

	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()
	if scene.rig == nil || scene.geo == nil {
		t.Fatal("场景装配不全")
	}
	if len(scene.landCells)+len(scene.waterCells) != len(shape.Cells) {
		t.Errorf("格子分流不对：%d + %d ≠ %d", len(scene.landCells), len(scene.waterCells), len(shape.Cells))
	}
	scene.setTerrain(golden)
	if scene.fade == nil || scene.fade.season != sim.DefaultSeason {
		t.Errorf("换季状态机没起在默认季：%v", scene.fade)
	}
	// Advance：湖面时钟跟倍率（TS propsActive 门控：没水没树就冻住），换季按现实秒
	was := scene.sceneTime
	scene.Advance(2.5, 2.5)
	if len(scene.waterCells) > 0 {
		if scene.sceneTime != was+2.5 {
			t.Errorf("sceneTime %v ≠ %v", scene.sceneTime, was+2.5)
		}
	} else if scene.sceneTime != was {
		t.Errorf("没水格不该走时钟：%v ≠ %v", scene.sceneTime, was)
	}
	scene.SetSeason("winter")
	scene.Advance(0, 1.0)
	if !scene.fade.fading && scene.fade.blend == 0 && scene.fade.frozen == 0 {
		t.Error("换季后 fade 没动（advance 应按现实秒推）")
	}
}

// TestSceneSeasonBeforePalette：季节先于色板到货（启动即秋天的实况）时，
// setTerrain 必须按记住的季节铺底色——不走春→秋的假淡入（TS 建场即当季）。
func TestSceneSeasonBeforePalette(t *testing.T) {
	golden := loadTerrainGolden(t)
	frame := sim.TileFrame{Cols: 8, Rows: 8}
	shape := sim.ShapeMap(frame, 7)
	terrain := sim.BuildTerrain(frame, shape.Inside, 7, sim.TerrainProfiles[sim.DefaultTerrain])
	covers := sim.BuildCovers(terrain, 7)
	tiles := sim.BuildTileMap(frame, terrain, covers)
	scene, err := newScene(game.SceneOptions{Grid: &shape, Tiles: tiles})
	if err != nil {
		t.Fatalf("newScene：%v", err)
	}
	defer scene.Dispose()

	scene.SetSeason("autumn") // 色板还没到（fade == nil），季节必须被记住
	if scene.season != "autumn" {
		t.Fatalf("fade 未建时 SetSeason 没记住季节：%q", scene.season)
	}
	scene.setTerrain(golden)
	if scene.fade.season != "autumn" || scene.fade.fading {
		t.Errorf("色板晚到没按当季铺底：season=%v fading=%v（want autumn/不过渡）", scene.fade.season, scene.fade.fading)
	}
	want := scene.groundFill.colorsOf("autumn")
	for i := range want {
		if scene.groundFill.colors.now[i] != want[i] {
			t.Fatalf("地面底色不是秋色（第 %d 通道 %v ≠ %v）", i, scene.groundFill.colors.now[i], want[i])
		}
	}
}
