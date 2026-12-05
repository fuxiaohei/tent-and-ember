package sim

import "testing"

// 镜像 TS test/core/hex/caravanPost.test.ts（rev acb1c08）。

var (
	caravanFlat   = TileInfo{Inside: true, Terrain: TerrainFlat}
	caravanLake   = TileInfo{Inside: true, Terrain: TerrainLake}
	caravanForest = TileInfo{Inside: true, Terrain: TerrainForest, Element: GroundDenseForest}
)

// caravanEntry 是 rowMap 的一行：格子与这一格的材质（TS 元组 [TileCoord, TileInfo]）。
type caravanEntry struct {
	coord TileCoord
	info  TileInfo
}

// caravanRowMap 是一行格子的小岛：只登记的格子在地块内（行外都算图外，所以整行都是地图边缘）。
// 返回的 cells 就是挑格时的先后（同距时取它）。
func caravanRowMap(entries []caravanEntry) (*TileMap, []TileCoord) {
	frame := TileFrame{Cols: 8, Rows: 2}
	cells := make([]TileInfo, frame.Cols*frame.Rows)
	for row := 0; row < frame.Rows; row++ {
		for col := 0; col < frame.Cols; col++ {
			cells[LocalKey(frame, col, row)] = TileInfo{Inside: false, Terrain: TerrainFlat}
		}
	}
	order := make([]TileCoord, 0, len(entries))
	for _, entry := range entries {
		order = append(order, entry.coord)
		cells[LocalKey(frame, entry.coord.Col, entry.coord.Row)] = entry.info
	}
	return &TileMap{frame: frame, cells: cells}, order
}

// caravanPlainRow 是 cols 0..count-1 的一整行平地；单行格子的中心距只看列差。
func caravanPlainRow(count int) (*TileMap, []TileCoord) {
	entries := make([]caravanEntry, 0, count)
	for col := 0; col < count; col++ {
		entries = append(entries, caravanEntry{coord: TileCoord{Col: col, Row: 0}, info: caravanFlat})
	}
	return caravanRowMap(entries)
}

// caravanMarkedRow 是 TS make(marks)：cols 0..count-1 一行，marks 里的列换材质。
func caravanMarkedRow(marks map[int]TileInfo, count int) (*TileMap, []TileCoord) {
	entries := make([]caravanEntry, 0, count)
	for col := 0; col < count; col++ {
		info := caravanFlat
		if marked, ok := marks[col]; ok {
			info = marked
		}
		entries = append(entries, caravanEntry{coord: TileCoord{Col: col, Row: 0}, info: info})
	}
	return caravanRowMap(entries)
}

// TS it：取离市场最近的贴边格，贴着工地的格与田格不算候选
func TestCaravanPostNearestEdgeExcludingSitesAndFields(t *testing.T) {
	tiles, cells := caravanPlainRow(6)
	market := TileCoord{Col: 1, Row: 0}
	// 市场在 (1,0)：(0,0) 与 (2,0) 贴着工地出局，最近的候选是两列外的 (3,0)
	got, ok := CaravanPostOf(cells, tiles, []BuildSite{{Coord: market}}, market, nil)
	if !ok || got != (TileCoord{Col: 3, Row: 0}) {
		t.Fatalf("应挑 (3,0)，实得 %+v", got)
	}
	// (3,0) 是田：田格也出局，最近候选退到 (4,0)
	got, ok = CaravanPostOf(cells, tiles, []BuildSite{{Coord: market}}, market, []TileCoord{{Col: 3, Row: 0}})
	if !ok || got != (TileCoord{Col: 4, Row: 0}) {
		t.Fatalf("田格出局应退到 (4,0)，实得 %+v", got)
	}
}

// TS it：水面格跳过；空地优先于更近的树格，都带元素才退回按远近
func TestCaravanPostWaterAndClearPreference(t *testing.T) {
	market := TileCoord{Col: 1, Row: 0}
	sites := []BuildSite{{Coord: market}}

	// (3,0) 是水：最近候选退到 (4,0)
	waterTiles, waterCells := caravanMarkedRow(map[int]TileInfo{3: caravanLake}, 6)
	got, ok := CaravanPostOf(waterCells, waterTiles, sites, market, nil)
	if !ok || got != (TileCoord{Col: 4, Row: 0}) {
		t.Fatalf("水格应跳过，实得 %+v", got)
	}

	// (2,1) 是树，还是离市场最近的候选：宁远也要空地，取走得到的空地 (3,0)
	treedTiles, treedCells := caravanRowMap([]caravanEntry{
		{coord: TileCoord{Col: 4, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 3, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 2, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 1, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 0, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 4, Row: 1}, info: caravanFlat},
		{coord: TileCoord{Col: 3, Row: 1}, info: caravanFlat},
		{coord: TileCoord{Col: 2, Row: 1}, info: caravanForest},
		{coord: TileCoord{Col: 1, Row: 1}, info: caravanFlat},
		{coord: TileCoord{Col: 0, Row: 1}, info: caravanFlat},
	})
	got, ok = CaravanPostOf(treedCells, treedTiles, sites, market, nil)
	if !ok || got != (TileCoord{Col: 3, Row: 0}) {
		t.Fatalf("宁远也要空地，实得 %+v", got)
	}

	// 候选 (3,0)/(4,0)/(5,0) 都是树：一格空地都没有，取走得到又最近的 (3,0)
	bothTiles, bothCells := caravanMarkedRow(map[int]TileInfo{3: caravanForest, 4: caravanForest, 5: caravanForest}, 6)
	got, ok = CaravanPostOf(bothCells, bothTiles, sites, market, nil)
	if !ok || got != (TileCoord{Col: 3, Row: 0}) {
		t.Fatalf("没空地应按远近取 (3,0)，实得 %+v", got)
	}
}

// TS it：隔着树墙走不到市场的格不算数：宁远也取走得到的格
func TestCaravanPostReachablePreference(t *testing.T) {
	// 市场 (4,0)，(5,0) 的树墙把 (6,0)/(7,0) 封在市场走不到的一侧；(2,0) 是田不当候选
	market := TileCoord{Col: 4, Row: 0}
	sites := []BuildSite{{Coord: market}}
	fields := []TileCoord{{Col: 2, Row: 0}}
	make := func(left TileInfo) (*TileMap, []TileCoord) {
		entries := make([]caravanEntry, 0, 8)
		for col := 0; col < 8; col++ {
			info := caravanFlat
			switch {
			case col == 5:
				info = caravanForest
			case col == 1:
				info = left
			}
			entries = append(entries, caravanEntry{coord: TileCoord{Col: col, Row: 0}, info: info})
		}
		return caravanRowMap(entries)
	}
	// 走不到的 (6,0) 离市场最近，也要让位给走得到的 (1,0)
	flatTiles, flatCells := make(caravanFlat)
	got, ok := CaravanPostOf(flatCells, flatTiles, sites, market, fields)
	if !ok || got != (TileCoord{Col: 1, Row: 0}) {
		t.Fatalf("应取走得到的 (1,0)，实得 %+v", got)
	}
	// 左边只剩树格 (1,0)（它的树把 (0,0) 也封了）：走得到的树格照样赢过近处走不到的空地
	treedTiles, treedCells := make(caravanForest)
	got, ok = CaravanPostOf(treedCells, treedTiles, sites, market, fields)
	if !ok || got != (TileCoord{Col: 1, Row: 0}) {
		t.Fatalf("走得到的树格应赢，实得 %+v", got)
	}
}

// TS it：候选全都走不到市场也照立旗，按空地与远近兜底
func TestCaravanPostFallbackWhenUnreachable(t *testing.T) {
	// (3,0)/(5,0) 两道树墙把两侧都封死；(6,0) 也是树，兜底时输给同距的空地 (2,0)
	tiles, cells := caravanMarkedRow(map[int]TileInfo{3: caravanForest, 5: caravanForest, 6: caravanForest}, 8)
	market := TileCoord{Col: 4, Row: 0}
	got, ok := CaravanPostOf(cells, tiles, []BuildSite{{Coord: market}}, market, nil)
	if !ok || got != (TileCoord{Col: 2, Row: 0}) {
		t.Fatalf("兜底应取空地 (2,0)，实得 %+v", got)
	}
}

// TS it：同距取 cells 行序在前的；没有候选回 null
func TestCaravanPostTieBreakAndNone(t *testing.T) {
	market := TileCoord{Col: 2, Row: 0}
	// (0,0) 与 (4,0) 离 (2,0) 一样远：cells 倒着给，先登记的赢
	tiles, cells := caravanRowMap([]caravanEntry{
		{coord: TileCoord{Col: 4, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 3, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 2, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 1, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 0, Row: 0}, info: caravanFlat},
	})
	got, ok := CaravanPostOf(cells, tiles, []BuildSite{{Coord: market}}, market, nil)
	if !ok || got != (TileCoord{Col: 4, Row: 0}) {
		t.Fatalf("同距应取行序在前的 (4,0)，实得 %+v", got)
	}
	// 两个候选都淹在水里：没有出现点
	floodedTiles, floodedCells := caravanRowMap([]caravanEntry{
		{coord: TileCoord{Col: 4, Row: 0}, info: caravanLake},
		{coord: TileCoord{Col: 3, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 2, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 1, Row: 0}, info: caravanFlat},
		{coord: TileCoord{Col: 0, Row: 0}, info: caravanLake},
	})
	if _, ok := CaravanPostOf(floodedCells, floodedTiles, []BuildSite{{Coord: market}}, market, nil); ok {
		t.Fatal("没有候选应回空")
	}
}
