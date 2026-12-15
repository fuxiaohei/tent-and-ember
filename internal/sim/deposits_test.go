package sim

// 镜像 TS test/core/hex/deposits.test.ts（v0.4.8）。

import "testing"

var depositTestFrame = TileFrame{Cols: 24, Rows: 24}

type depositFixture struct {
	options DepositBuildOptions
	land    *ordSet
}

func newDepositFixture(water, stone, secondWater bool) depositFixture {
	tiles := []TerrainTile{}
	land := newOrdSet()
	for row := 4; row < 20; row++ {
		for col := 4; col < 20; col++ {
			terrain := TerrainMeadow
			if water && col >= 8 && col < 12 && row >= 8 && row < 12 {
				terrain = TerrainLake
			}
			if secondWater && col >= 15 && col < 18 && row >= 15 && row < 18 {
				terrain = TerrainLake
			}
			if stone && col >= 16 && col < 19 && row >= 5 && row < 9 {
				terrain = TerrainGravel
				if col == 16 && row == 5 {
					terrain = TerrainRocky
				}
			}
			tiles = append(tiles, TerrainTile{TileCoord: TileCoord{Col: col, Row: row}, Terrain: terrain})
			land.add(LocalKey(depositTestFrame, col, row))
		}
	}
	terr := newOrdMap[Terrain]()
	landSet := newOrdSet()
	for _, tile := range tiles {
		key := LocalKey(depositTestFrame, tile.Col, tile.Row)
		terr.set(key, tile.Terrain)
		landSet.add(key)
	}
	terrain := &TerrainMap{Tiles: tiles, frame: depositTestFrame, land: landSet, terr: terr}
	forbidden := newOrdSet()
	forbidden.add(LocalKey(depositTestFrame, 5, 5))
	covers := newOrdMap[TreeCover]()
	return depositFixture{
		land: land,
		options: DepositBuildOptions{
			Frame: depositTestFrame, Terrain: terrain, Covers: covers,
			Land: land, Forbidden: forbidden, Seed: 20261113,
		},
	}
}

func depositWaterNear(t *TerrainMap, col, row int) bool {
	for _, near := range Neighbors(col, row) {
		if value, ok := t.TerrainAt(near.Col, near.Row); ok && IsWaterTerrain(value) {
			return true
		}
	}
	return false
}

func depositWithinTwoOfWater(t *TerrainMap, col, row int) bool {
	if depositWaterNear(t, col, row) {
		return true
	}
	for _, near := range Neighbors(col, row) {
		if depositWaterNear(t, near.Col, near.Row) {
			return true
		}
	}
	return false
}

func TestDepositsPlaceNearWaterAndStone(t *testing.T) {
	fx := newDepositFixture(true, true, false)
	deposits := BuildDeposits(fx.options)
	clay, iron := 0, 0
	for _, deposit := range deposits {
		key := LocalKey(depositTestFrame, deposit.Col, deposit.Row)
		if !fx.land.has2(key) || fx.options.Forbidden.has2(key) {
			t.Fatalf("deposit 落错格: %+v", deposit)
		}
		terrain, _ := fx.options.Terrain.TerrainAt(deposit.Col, deposit.Row)
		switch deposit.Kind {
		case DepositClay:
			clay++
			if !depositWithinTwoOfWater(fx.options.Terrain, deposit.Col, deposit.Row) {
				t.Fatalf("clay 离水太远: %+v", deposit)
			}
		case DepositIronOre:
			iron++
			if terrain != TerrainRocky && terrain != TerrainGravel {
				t.Fatalf("iron-ore 不在石滩: %+v %s", deposit, terrain)
			}
		}
	}
	if clay < 10 || iron < 8 {
		t.Fatalf("clay=%d iron=%d", clay, iron)
	}
	again := BuildDeposits(fx.options)
	if len(again) != len(deposits) {
		t.Fatalf("数量不稳定: %d vs %d", len(again), len(deposits))
	}
	for i := range deposits {
		if again[i] != deposits[i] {
			t.Fatalf("可复现失败 @%d: %+v vs %+v", i, again[i], deposits[i])
		}
	}
}

func TestDepositsFallbackAndMultiLake(t *testing.T) {
	fx := newDepositFixture(false, false, false)
	deposits := BuildDeposits(fx.options)
	kinds := map[DepositKind]bool{}
	cells := map[string]bool{}
	for _, deposit := range deposits {
		kinds[deposit.Kind] = true
		key := TileKey(deposit.TileCoord)
		if cells[key] {
			t.Fatalf("矿点重叠: %s", key)
		}
		cells[key] = true
	}
	if !kinds[DepositClay] || !kinds[DepositIronOre] || len(deposits) == 0 {
		t.Fatalf("无湖无石滩应各长一片: kinds=%v count=%d", kinds, len(deposits))
	}

	lakes := newDepositFixture(true, false, true)
	clay := BuildDeposits(lakes.options)
	first, second := 0, 0
	for _, deposit := range clay {
		if deposit.Kind != DepositClay {
			continue
		}
		if deposit.Col < 13 && deposit.Row < 13 {
			first++
		}
		if deposit.Col >= 13 && deposit.Row >= 13 {
			second++
		}
	}
	if !(first > 0 && second > 0 && first != second) {
		t.Fatalf("多湖黏土分配 first=%d second=%d", first, second)
	}
}

func TestDepositTileResourcesAndWithout(t *testing.T) {
	props := MapProps{Deposits: []DepositPlacement{
		{Kind: DepositClay, TileCoord: TileCoord{Col: 1, Row: 2}, Amount: 200},
		{Kind: DepositIronOre, TileCoord: TileCoord{Col: 1, Row: 2}, Amount: 500},
		{Kind: DepositClay, TileCoord: TileCoord{Col: 3, Row: 4}, Amount: 144},
	}}
	noFish := newOrdMap[FishStock]()
	res := TileResourcesOf(&props, noFish, GridFrame, TileCoord{Col: 1, Row: 2})
	if res.Clay != 200 || res.Iron != 500 {
		t.Fatalf("TileResources deposit = %+v", res)
	}
	if TileDepositOf(&props, TileCoord{Col: 1, Row: 2}) == nil || TileDepositOf(&props, TileCoord{Col: 0, Row: 0}) != nil {
		t.Fatal("TileDepositOf 不符")
	}
	trimmed := WithoutDeposits(&props, TileCoord{Col: 1, Row: 2})
	if len(trimmed.Deposits) != 1 || trimmed.Deposits[0].Col != 3 {
		t.Fatalf("WithoutDeposits = %+v", trimmed.Deposits)
	}
	if WithoutDeposits(&props, TileCoord{Col: 9, Row: 9}) != &props {
		t.Fatal("没矿点应原样交回同一份")
	}
}
