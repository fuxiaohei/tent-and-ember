package sim

// festival_tile_test.go（TS test/core/hex/festivalTile.test.ts 1:1 翻译）：
// 围欢站位（圈数/每格 3 人/先近后远/障碍跳格）与节庆中心落格。
// TS 的小图是任意坐标 mock；这里用 16×16 真 TileMap、中心内移（(8,8)），
// 结论与坐标原点无关。

import "testing"

func festivalMap(entries map[TileCoord]TileInfo) *TileMap {
	frame := TileFrame{Cols: 16, Rows: 16}
	tiles := &TileMap{frame: frame, cells: make([]TileInfo, frame.Cols*frame.Rows)}
	for coord, info := range entries {
		if InFrame(frame, coord.Col, coord.Row) {
			tiles.cells[LocalKey(frame, coord.Col, coord.Row)] = info
		}
	}
	return tiles
}

// festivalDisk 以 center 为心、半径 radius 的小图：没给的地表全铺平地，后来的覆盖先铺的。
func festivalDisk(center TileCoord, radius int, extra map[TileCoord]TileInfo) *TileMap {
	entries := map[TileCoord]TileInfo{}
	for dcol := -radius; dcol <= radius; dcol++ {
		for drow := -radius; drow <= radius; drow++ {
			coord := TileCoord{Col: center.Col + dcol, Row: center.Row + drow}
			if HexDistance(center, coord) <= radius {
				entries[coord] = TileInfo{Inside: true, Terrain: TerrainFlat}
			}
		}
	}
	for coord, info := range extra {
		entries[coord] = info
	}
	return festivalMap(entries)
}

func festivalFlat(coord TileCoord) TileInfo {
	return TileInfo{Inside: true, Terrain: TerrainFlat}
}

func TestFestivalSpotsOf(t *testing.T) {
	center := TileCoord{Col: 8, Row: 8}
	spots := FestivalSpotsOf(center, festivalDisk(center, 4, nil), nil, nil)

	// 一圈 6 / 12 / 18 格，每格 3 人
	if len(spots) != 108 {
		t.Errorf("总数 %d ≠ 108", len(spots))
	}
	for distance, want := range map[int]int{1: 18, 2: 36, 3: 54} {
		count := 0
		for _, spot := range spots {
			if HexDistance(center, spot.Coord) == distance {
				count++
			}
		}
		if count != want {
			t.Errorf("第 %d 圈 %d 人 ≠ %d", distance, count, want)
		}
	}
	perTile := map[TileCoord][]int{}
	for _, spot := range spots {
		perTile[spot.Coord] = append(perTile[spot.Coord], spot.Slot)
	}
	for coord, slots := range perTile {
		if len(slots) != 3 || slots[0] != 0 || slots[1] != 1 || slots[2] != 2 {
			t.Errorf("%+v 的槽位 %v ≠ [0 1 2]", coord, slots)
		}
	}
	for i := 1; i < len(spots); i++ {
		if HexDistance(center, spots[i-1].Coord) > HexDistance(center, spots[i].Coord) {
			t.Fatal("该先近后远")
		}
	}
}

func TestFestivalSpotsBlocked(t *testing.T) {
	center := TileCoord{Col: 8, Row: 8}
	ring := Neighbors(center.Col, center.Row)
	building, annex := ring[0], ring[1]
	forest, stone := ring[2], ring[3]
	lake, post := ring[4], ring[5]
	tiles := festivalDisk(center, 4, map[TileCoord]TileInfo{
		forest: {Inside: true, Terrain: TerrainFlat, Element: GroundDenseForest},
		stone:  {Inside: true, Terrain: TerrainFlat, Element: GroundManyStones},
		lake:   {Inside: true, Terrain: TerrainLake},
	})
	sites := []BuildSite{{Building: "sawmill", Coord: building, Annexes: []TileCoord{annex}}}
	spots := FestivalSpotsOf(center, tiles, sites, &post)

	used := map[TileCoord]bool{}
	for _, spot := range spots {
		used[spot.Coord] = true
	}
	for name, coord := range map[string]TileCoord{
		"建筑格": building, "附属格": annex, "树格": forest,
		"石格": stone, "湖格": lake, "旗标格": post,
	} {
		if used[coord] {
			t.Errorf("%s不该站人", name)
		}
	}
	// 一圈六格全废，一圈没人；人都在外圈
	for _, spot := range spots {
		if HexDistance(center, spot.Coord) == 1 {
			t.Fatal("一圈该没人")
		}
	}
}

func TestFestivalSpotsEmpty(t *testing.T) {
	center := TileCoord{Col: 8, Row: 8}
	tiles := festivalMap(map[TileCoord]TileInfo{center: festivalFlat(center)})
	if spots := FestivalSpotsOf(center, tiles, nil, nil); len(spots) != 0 {
		t.Errorf("周围没空地该交空表：%d 条", len(spots))
	}
}

func TestFestivalTileOf(t *testing.T) {
	camp := TileCoord{Col: 8, Row: 8}
	ring := Neighbors(camp.Col, camp.Row)
	open := ring[4]
	flatEntries := map[TileCoord]TileInfo{camp: festivalFlat(camp)}
	waterEntries := map[TileCoord]TileInfo{camp: festivalFlat(camp)}
	for _, coord := range ring {
		flatEntries[coord] = festivalFlat(coord)
		waterEntries[coord] = TileInfo{Inside: true, Terrain: TerrainLake}
	}
	flat := festivalMap(flatEntries)
	water := festivalMap(waterEntries)

	sites := []BuildSite{}
	for _, coord := range ring {
		if coord == open {
			continue
		}
		sites = append(sites, BuildSite{Building: "residence", Coord: coord})
	}
	// 六个邻居占五个，剩下那块就是落点
	if got := FestivalTileOf(camp, flat, sites, nil); got != open {
		t.Errorf("落点 %+v ≠ 唯一空地 %+v", got, open)
	}
	// 全占着落回营地
	full := []BuildSite{}
	for _, coord := range ring {
		full = append(full, BuildSite{Building: "residence", Coord: coord})
	}
	if got := FestivalTileOf(camp, flat, full, nil); got != camp {
		t.Errorf("全占着该落回营地：%+v", got)
	}
	// 全是湖（走不通）也落回营地
	if got := FestivalTileOf(camp, water, nil, nil); got != camp {
		t.Errorf("全湖该落回营地：%+v", got)
	}
	// 空着的时候落点就是邻居里的一块，而且同一张图不跳
	first := FestivalTileOf(camp, flat, nil, nil)
	if second := FestivalTileOf(camp, flat, nil, nil); first != second {
		t.Error("同一张图不该跳")
	}
	inRing := false
	for _, coord := range ring {
		if coord == first {
			inRing = true
		}
	}
	if !inRing {
		t.Errorf("落点 %+v 该在邻居圈里", first)
	}
	// 商队旗标格不落中心
	post := ring[0]
	if got := FestivalTileOf(camp, flat, nil, &post); got == post {
		t.Error("旗标格不该落中心")
	}
}
