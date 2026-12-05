package sim

import (
	"slices"
	"testing"
)

// 镜像 TS test/core/hex/coverage.test.ts（rev acb1c08）。

// coverageTilesWhere 是只按格位置判内外的地图；没有地面元素，去掉元素是空操作（TS tilesWhere）。
// TS mock 对任意坐标都答话；Go 帧盖住测试扫到的 3..7 视野即可，语义一致。
func coverageTilesWhere(inside func(coord TileCoord) bool) *TileMap {
	frame := TileFrame{Cols: 8, Rows: 8}
	cells := make([]TileInfo, frame.Cols*frame.Rows)
	for row := 0; row < frame.Rows; row++ {
		for col := 0; col < frame.Cols; col++ {
			info := TileInfo{Inside: false, Terrain: TerrainFlat}
			if inside(TileCoord{Col: col, Row: row}) {
				info = TileInfo{Inside: true, Terrain: TerrainFlat}
			}
			cells[LocalKey(frame, col, row)] = info
		}
	}
	return &TileMap{frame: frame, cells: cells}
}

// coverageKeysOf 是 TS cells.map(tileKey)。
func coverageKeysOf(cells []TileCoord) []string {
	keys := make([]string, 0, len(cells))
	for _, cell := range cells {
		keys = append(keys, TileKey(cell))
	}
	return keys
}

// coveragePond 是中间一格湖：land 里列出的邻格是陆地，其余全是水（TS pond）。
func coveragePond(land []TileCoord) *TileMap {
	dry := map[string]struct{}{}
	for _, cell := range land {
		dry[TileKey(cell)] = struct{}{}
	}
	frame := TileFrame{Cols: 8, Rows: 8}
	cells := make([]TileInfo, frame.Cols*frame.Rows)
	for row := 0; row < frame.Rows; row++ {
		for col := 0; col < frame.Cols; col++ {
			info := TileInfo{Inside: true, Terrain: TerrainLake}
			if _, ok := dry[TileKey(TileCoord{Col: col, Row: row})]; ok {
				info = TileInfo{Inside: true, Terrain: TerrainFlat}
			}
			cells[LocalKey(frame, col, row)] = info
		}
	}
	return &TileMap{frame: frame, cells: cells}
}

var coverageOpen = coverageTilesWhere(func(TileCoord) bool { return true })

// TS it：半径 2 是 19 格，半径 0 只有脚下这一格
func TestCoverageCellsRadius(t *testing.T) {
	if got := CoverageCells(TileCoord{Col: 5, Row: 5}, 2, coverageOpen); len(got) != 19 {
		t.Fatalf("半径 2 应 19 格，实得 %d", len(got))
	}
	got := CoverageCells(TileCoord{Col: 5, Row: 5}, 0, coverageOpen)
	if len(got) != 1 || got[0] != (TileCoord{Col: 5, Row: 5}) {
		t.Fatalf("半径 0 应只有脚下这一格，实得 %v", got)
	}
}

// TS it：范围止于地块边缘：海面那几格不算，岸上缺一角
func TestCoverageCellsCoastEdge(t *testing.T) {
	coast := coverageTilesWhere(func(coord TileCoord) bool { return coord.Col <= 5 })
	keys := coverageKeysOf(CoverageCells(TileCoord{Col: 5, Row: 5}, 2, coast))
	if !slices.Contains(keys, "5,5") {
		t.Fatal("应含 5,5")
	}
	if !slices.Contains(keys, "4,5") {
		t.Fatal("应含 4,5")
	}
	if slices.Contains(keys, "6,5") {
		t.Fatal("不该含 6,5")
	}
	if slices.Contains(keys, "6,6") {
		t.Fatal("不该含 6,6")
	}
	if len(keys) >= 19 {
		t.Fatalf("岸上缺一角应少于 19 格，实得 %d", len(keys))
	}
}

// TS it：渔场用最近的陆地格：并列时按 row、再按 col
func TestCoverageAccessTileFishery(t *testing.T) {
	center := TileCoord{Col: 5, Row: 5}
	if got := AccessTileOf(center, "fishery", coveragePond([]TileCoord{{Col: 6, Row: 5}, {Col: 4, Row: 5}})); got != (TileCoord{Col: 4, Row: 5}) {
		t.Fatalf("并列应按 row、再按 col，实得 %+v", got)
	}
	if got := AccessTileOf(center, "fishery", coveragePond([]TileCoord{{Col: 6, Row: 5}})); got != (TileCoord{Col: 6, Row: 5}) {
		t.Fatalf("应取唯一的陆地格，实得 %+v", got)
	}
	// 四周全是水：退回自己那一格
	if got := AccessTileOf(center, "fishery", coveragePond(nil)); got != center {
		t.Fatalf("全水应退回自己，实得 %+v", got)
	}
}

// TS it：陆上建筑就站自己那一格
func TestCoverageAccessTileLandBuilding(t *testing.T) {
	at := TileCoord{Col: 2, Row: 3}
	if got := AccessTileOf(at, "lumber-camp", coveragePond([]TileCoord{{Col: 2, Row: 3}})); got != at {
		t.Fatalf("陆上建筑应站自己那一格，实得 %+v", got)
	}
}
