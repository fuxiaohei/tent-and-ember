package sim

import "testing"

// 镜像 TS test/core/hex/reach.test.ts（rev acb1c08）。

// —— 测试小图的坐标平移（reach / roads / harvest 共用）——
//
// TS 的 mock 小图以原点为中心，会用到负坐标；Go 的 TileMap 帧只收非负坐标
// （Get 对帧外一律「不存在」）。约定：TS 原坐标字面量在构造处经 mockShift 平移
// (+30,+30)，此后一律用平移后的坐标（变量 / 断言都一样）。
// 行平移量取偶数：odd-r 行奇偶不变，六边几何、距离与并列序逐格等价。
const mockShiftCells = 30

// mockFrame 是平移后的小图帧（60 × 60，够盖住 TS 区域 |col|,|row| < 24）。
var mockFrame = TileFrame{Cols: 2 * mockShiftCells, Rows: 2 * mockShiftCells}

// mockShift 是 TS 测试坐标 → Go 帧坐标。
func mockShift(c TileCoord) TileCoord {
	return TileCoord{Col: c.Col + mockShiftCells, Row: c.Row + mockShiftCells}
}

// mockShiftAll 是一串坐标的批量平移（TS 数组字面量 → Go 帧坐标）。
func mockShiftAll(cells []TileCoord) []TileCoord {
	out := make([]TileCoord, len(cells))
	for i, cell := range cells {
		out[i] = mockShift(cell)
	}
	return out
}

// mockAdjacent 是 TS neighbors(a).toContainEqual(b) 的判据。
func mockAdjacent(from, to TileCoord) bool {
	for _, next := range Neighbors(from.Col, from.Row) {
		if next == to {
			return true
		}
	}
	return false
}

var (
	reachFlat   = TileInfo{Inside: true, Terrain: TerrainFlat}
	reachForest = TileInfo{Inside: true, Terrain: TerrainForest, Element: GroundDenseForest}
	reachLake   = TileInfo{Inside: true, Terrain: TerrainLake}
	reachStony  = TileInfo{Inside: true, Terrain: TerrainRocky, Element: GroundManyStones}
)

// reachWallCells 是一列 40 格的林子墙（TS Array.from({length:40},(_,index)=>({col:3,row:index-20}))）。
func reachWallCells() []TileCoord {
	cells := make([]TileCoord, 0, 40)
	for index := 0; index < 40; index++ {
		cells = append(cells, mockShift(TileCoord{Col: 3, Row: index - 20}))
	}
	return cells
}

// reachExceptRow 是 TS cells.filter((cell) => cell.row !== row)（留缺口）。
// row 是 TS 原行号。
func reachExceptRow(cells []TileCoord, row int) []TileCoord {
	var out []TileCoord
	for _, cell := range cells {
		if cell.Row != row+mockShiftCells {
			out = append(out, cell)
		}
	}
	return out
}

// reachTilesBlockedAt 是一张方方正正的空地小图：blocked 里的几格换成给的那一种；图外当作不存在。
// size 是 TS 以原点计的半边长（|col|,|row| < size 才在图里）。
func reachTilesBlockedAt(blocked []TileCoord, tile TileInfo, size int) *TileMap {
	keys := map[string]struct{}{}
	for _, cell := range blocked {
		keys[TileKey(cell)] = struct{}{}
	}
	cells := make([]TileInfo, mockFrame.Cols*mockFrame.Rows)
	for row := 0; row < mockFrame.Rows; row++ {
		for col := 0; col < mockFrame.Cols; col++ {
			at := TileCoord{Col: col, Row: row}
			ts := TileCoord{Col: col - mockShiftCells, Row: row - mockShiftCells}
			info := TileInfo{Inside: false, Terrain: TerrainFlat}
			if absInt(ts.Col) < size && absInt(ts.Row) < size {
				info = reachFlat
				if _, ok := keys[TileKey(at)]; ok {
					info = tile
				}
			}
			cells[LocalKey(mockFrame, col, row)] = info
		}
	}
	return &TileMap{frame: mockFrame, cells: cells}
}

// TS it：空地上走得到、同一格也算；一列林子挡路，留个缺口就通
func TestReachWalkableAndWallGap(t *testing.T) {
	open := reachTilesBlockedAt(nil, reachForest, 20)
	if !HasPath(mockShift(TileCoord{0, 0}), mockShift(TileCoord{5, 5}), open) {
		t.Fatal("空地上应走得到")
	}
	if !HasPath(mockShift(TileCoord{2, 2}), mockShift(TileCoord{2, 2}), open) {
		t.Fatal("同一格也算走得到")
	}

	// 一列林子把地图截成两半就走不过去，绕开那一列又能走
	wall := reachWallCells()
	if HasPath(mockShift(TileCoord{0, 0}), mockShift(TileCoord{6, 0}), reachTilesBlockedAt(wall, reachForest, 20)) {
		t.Fatal("一列林子应挡路")
	}
	// 墙上留一个缺口，路就通了
	gap := reachExceptRow(wall, 0)
	if !HasPath(mockShift(TileCoord{0, 0}), mockShift(TileCoord{6, 0}), reachTilesBlockedAt(gap, reachForest, 20)) {
		t.Fatal("缺口应通")
	}
}

// TS it：水面和石滩一样过不去；最短路线含起点与终点，走不到交回空
func TestReachWaterStoneAndShortestWalk(t *testing.T) {
	wall := reachWallCells()
	if HasPath(mockShift(TileCoord{0, 0}), mockShift(TileCoord{6, 0}), reachTilesBlockedAt(wall, reachLake, 20)) {
		t.Fatal("水面应挡路")
	}
	if HasPath(mockShift(TileCoord{0, 0}), mockShift(TileCoord{6, 0}), reachTilesBlockedAt(wall, reachStony, 20)) {
		t.Fatal("石滩应挡路")
	}

	// 最短路线：每一步都相邻；走不到交回空，同格交回一格
	tiles := reachTilesBlockedAt(nil, reachForest, 20)
	path := ShortestWalk(mockShift(TileCoord{0, 0}), mockShiftAll([]TileCoord{{3, 0}}), tiles)
	if len(path) != 4 {
		t.Fatalf("最短路线应 4 格，实得 %d", len(path))
	}
	if path[0] != mockShift(TileCoord{0, 0}) || path[len(path)-1] != mockShift(TileCoord{3, 0}) {
		t.Fatal("路线应含起点与终点")
	}
	for index := 1; index < len(path); index++ {
		if !mockAdjacent(path[index-1], path[index]) {
			t.Fatal("每一步都该相邻")
		}
	}

	same := ShortestWalk(mockShift(TileCoord{1, 1}), mockShiftAll([]TileCoord{{1, 1}}), tiles)
	if len(same) != 1 || same[0] != mockShift(TileCoord{1, 1}) {
		t.Fatal("同格应交回一格")
	}

	if got := ShortestWalk(mockShift(TileCoord{0, 0}), mockShiftAll([]TileCoord{{6, 0}}), reachTilesBlockedAt(reachWallCells(), reachForest, 20)); len(got) != 0 {
		t.Fatal("走不到应交回空")
	}
	// 缺口不在直线上：路线绕到第 2 行再回来，比直线长
	through := ShortestWalk(
		mockShift(TileCoord{0, 0}),
		mockShiftAll([]TileCoord{{6, 0}}),
		reachTilesBlockedAt(reachExceptRow(reachWallCells(), 2), reachForest, 20),
	)
	if len(through) == 0 || through[len(through)-1] != mockShift(TileCoord{6, 0}) {
		t.Fatal("路线应绕到终点")
	}
	if len(through) <= 7 {
		t.Fatalf("绕行路线应长于 7 格，实得 %d", len(through))
	}
	passRow2 := false
	for _, cell := range through {
		if cell.Row == 2+mockShiftCells {
			passRow2 = true
		}
	}
	if !passRow2 {
		t.Fatal("路线应经过第 2 行的缺口")
	}
}

// TS it：只有地块内的空地算走得过去
func TestReachWalkableRules(t *testing.T) {
	if !IsWalkable(reachFlat) {
		t.Fatal("空地走得过去")
	}
	if IsWalkable(reachForest) {
		t.Fatal("林子过不去")
	}
	if IsWalkable(reachLake) {
		t.Fatal("水面过不去")
	}
	if IsWalkable(TileInfo{Inside: false, Terrain: TerrainFlat}) {
		t.Fatal("地块外过不去")
	}
	// TS isWalkable(undefined) = false；Go 零值 TileInfo（Inside=false）= 不存在
	if IsWalkable(TileInfo{}) {
		t.Fatal("不存在的格过不去")
	}
}
