package world

// terrain_world_test.go（TS test/world/terrain.test.ts 1:1 翻译）：
// 地形四档 × 三个黄金种子成片可建；档位生效可测（多林更密、多湖水更多、多石滩更广）。

import (
	"testing"

	sim "tiny-town-go/internal/sim"
)

// terrainGoldenSeeds 三个黄金种子（TS scripts/collect 的 GOLDEN_SEEDS）。
var terrainGoldenSeeds = []uint32{20261113, 1, 7777}

// terrainPiecesOf 按六边相邻数连通块。
func terrainPiecesOf(tiles []sim.TileCoord) int {
	left := map[sim.TileCoord]bool{}
	for _, tile := range tiles {
		left[tile] = true
	}
	pieces := 0
	for len(left) > 0 {
		pieces++
		start := sim.TileCoord{}
		for coord := range left {
			start = coord
			break
		}
		delete(left, start)
		queue := []sim.TileCoord{start}
		for len(queue) > 0 {
			current := queue[len(queue)-1]
			queue = queue[:len(queue)-1]
			for _, next := range sim.Neighbors(current.Col, current.Row) {
				if left[next] {
					delete(left, next)
					queue = append(queue, next)
				}
			}
		}
	}
	return pieces
}

// terrainCountsOf 一档一种子的地形读数。
func terrainCountsOf(seed uint32, kind sim.TerrainKind) (landPieces, forest, forestPieces, water, stone int) {
	shape := sim.ShapeMap(sim.GridFrame, seed)
	m := sim.BuildTerrain(shape.Frame, shape.Inside, seed, sim.TerrainProfiles[kind])
	land := []sim.TileCoord{}
	forestTiles := []sim.TileCoord{}
	for _, tile := range m.Tiles {
		if !sim.IsWaterTerrain(tile.Terrain) {
			land = append(land, sim.TileCoord{Col: tile.Col, Row: tile.Row})
		}
		if tile.Terrain == "forest" {
			forestTiles = append(forestTiles, sim.TileCoord{Col: tile.Col, Row: tile.Row})
		}
		if sim.IsWaterTerrain(tile.Terrain) {
			water++
		}
		if tile.Terrain == "rocky" || tile.Terrain == "gravel" {
			stone++
		}
	}
	return terrainPiecesOf(land), len(forestTiles), terrainPiecesOf(forestTiles), water, stone
}

// TestTerrainKindsBuildable 四档 × 三个黄金种子：陆地单连通、营地落得下、市场放得下、商队点有解。
func TestTerrainKindsBuildable(t *testing.T) {
	for _, kind := range sim.TerrainKinds {
		for _, seed := range terrainGoldenSeeds {
			seed := seed
			stock := sim.ResourceStock{Wood: 1000, Stone: 1000, Food: 1000, Fish: 1000}
			w := CreateGameWorld(GameWorldOptions{
				Frame:     sim.GridFrame,
				Seed:      &seed,
				Terrain:   kind,
				Resources: &stock,
			})
			landPieces, _, _, _, _ := terrainCountsOf(seed, kind)
			campSpot, campOK := FreeSpot(w.View(), "base-camp")
			PlaceCamp(w, nil)
			marketSpot, marketOK := FreeSpot(w.View(), "market")
			if marketOK {
				w.Input.Place = &sim.PlaceRequest{Building: "market", Coord: marketSpot}
				w.Tick()
			}
			if landPieces != 1 {
				t.Errorf("%s seed=%d 陆地 %d 块 ≠ 1", kind, seed, landPieces)
			}
			if !campOK {
				t.Errorf("%s seed=%d 营地落不下（%v）", kind, seed, campSpot)
			}
			if !marketOK {
				t.Errorf("%s seed=%d 市场放不下", kind, seed)
			}
			if w.View().CaravanPost == nil {
				t.Errorf("%s seed=%d 商队点无解", kind, seed)
			}
		}
	}
}

// TestTerrainKindsEffect 档位生效：多林更密、多湖水更多、多石滩更广（同种子比标准档）。
func TestTerrainKindsEffect(t *testing.T) {
	for _, seed := range terrainGoldenSeeds {
		stdLand, stdForest, stdPieces, stdWater, stdStone := terrainCountsOf(seed, "standard")
		_, forest, pieces, _, _ := terrainCountsOf(seed, "forest")
		_, _, _, lakeWater, _ := terrainCountsOf(seed, "lake")
		_, _, _, _, stoneWide := terrainCountsOf(seed, "stone")
		_ = stdLand
		if !(forest > stdForest) {
			t.Errorf("seed=%d 多林不密：%d ≤ %d", seed, forest, stdForest)
		}
		if !(pieces > stdPieces) {
			t.Errorf("seed=%d 多林片数不增：%d ≤ %d", seed, pieces, stdPieces)
		}
		if !(lakeWater > stdWater) {
			t.Errorf("seed=%d 多湖水不多：%d ≤ %d", seed, lakeWater, stdWater)
		}
		if !(stoneWide > stdStone) {
			t.Errorf("seed=%d 多石滩不广：%d ≤ %d", seed, stoneWide, stdStone)
		}
	}
}
