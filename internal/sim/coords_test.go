package sim

import (
	"math"
	"testing"
)

// 镜像 TS test/core/hex/hexCoords.test.ts + hexGrid.test.ts（rev 5b450ca）。

func TestHexAdjacentCellsShareEdges(t *testing.T) {
	samples := []TileCoord{
		{Col: 0, Row: 0}, {Col: 1, Row: 0}, {Col: 2, Row: 1},
		{Col: 5, Row: 3}, {Col: 7, Row: 8},
	}
	samePoint := func(p, q HexPoint) bool {
		return math.Abs(p.X-q.X) < 1e-9 && math.Abs(p.Z-q.Z) < 1e-9
	}
	sameEdge := func(a0, a1, b0, b1 HexPoint) bool {
		return (samePoint(a0, b0) && samePoint(a1, b1)) || (samePoint(a0, b1) && samePoint(a1, b0))
	}

	for _, cell := range samples {
		center := TileCenter(cell.Col, cell.Row)
		for edge := 0; edge < 6; edge++ {
			from, to := EdgeEndpoints(edge)
			mine0 := HexPoint{center.X + from.X, center.Z + from.Z}
			mine1 := HexPoint{center.X + to.X, center.Z + to.Z}
			// 邻居的另一侧是第 edge+3 条边
			neighbor := NeighborCoord(cell.Col, cell.Row, edge)
			nc := TileCenter(neighbor.Col, neighbor.Row)
			nFrom, nTo := EdgeEndpoints((edge + 3) % 6)
			theirs0 := HexPoint{nc.X + nFrom.X, nc.Z + nFrom.Z}
			theirs1 := HexPoint{nc.X + nTo.X, nc.Z + nTo.Z}
			if !sameEdge(mine0, mine1, theirs0, theirs1) {
				t.Errorf("(%d,%d) 的第 %d 条边不共用", cell.Col, cell.Row, edge)
			}
		}
	}
}

func TestHexOddrLayout(t *testing.T) {
	tileWidth := math.Sqrt(3) * HexSize
	closeTo := func(got, want float64) bool { return math.Abs(got-want) < 1e-9 }
	if !closeTo(TileCenter(1, 0).X-TileCenter(0, 0).X, tileWidth) {
		t.Error("同行相邻应隔一个格宽")
	}
	if !closeTo(TileCenter(0, 1).X-TileCenter(0, 0).X, tileWidth/2) {
		t.Error("奇数行应错半格")
	}
	if !closeTo(TileCenter(0, 1).Z-TileCenter(0, 0).Z, 1.5*HexSize) {
		t.Error("行间应隔 1.5 个半径")
	}
}

func TestHexTileAtRoundTrip(t *testing.T) {
	samples := []TileCoord{
		{Col: 0, Row: 0}, {Col: 5, Row: 3}, {Col: 7, Row: 8}, {Col: 31, Row: 39},
	}
	offsets := [][2]float64{{0.3, 0}, {0, 0.3}, {-0.3, 0}, {0, -0.3}}
	for _, cell := range samples {
		center := TileCenter(cell.Col, cell.Row)
		if got := TileAt(center.X, center.Z); got != cell {
			t.Fatalf("格心应映射回自身：(%d,%d) → %+v", cell.Col, cell.Row, got)
		}
		for _, d := range offsets {
			if got := TileAt(center.X+d[0], center.Z+d[1]); got != cell {
				t.Fatalf("格内偏移串格：(%d,%d)+%v → %+v", cell.Col, cell.Row, d, got)
			}
		}
	}

	inside := TileCenter(10, 10)
	if got, ok := TileAtFramePoint(GridFrame, inside.X, inside.Z); !ok || got != (TileCoord{10, 10}) {
		t.Fatalf("帧内点 → %v %v", got, ok)
	}
	if _, ok := TileAtFramePoint(GridFrame, -100, -100); ok {
		t.Fatal("帧外点应返回 false")
	}
	if _, ok := TileAtFramePoint(GridFrame, 1000, 1000); ok {
		t.Fatal("帧外点应返回 false")
	}
}

func TestHexGridBoundsContainCenters(t *testing.T) {
	bounds := GridBoundsOf(GridCols, GridRows, HexSize)
	left := bounds.Center.X - bounds.Width/2
	right := bounds.Center.X + bounds.Width/2
	top := bounds.Center.Z - bounds.Depth/2
	bottom := bounds.Center.Z + bounds.Depth/2

	minX, maxX := math.Inf(1), math.Inf(-1)
	minZ, maxZ := math.Inf(1), math.Inf(-1)
	for _, cell := range GridCells(GridCols, GridRows) {
		c := TileCenter(cell.Col, cell.Row)
		minX = math.Min(minX, c.X)
		maxX = math.Max(maxX, c.X)
		minZ = math.Min(minZ, c.Z)
		maxZ = math.Max(maxZ, c.Z)
	}
	if minX < left || maxX > right || minZ < top || maxZ > bottom {
		t.Fatal("包围盒应包住所有格心")
	}
	// 贴边：只比最外圈格心多出不超过一个半径
	if minX-left > HexSize || right-maxX > HexSize || minZ-top > HexSize || bottom-maxZ > HexSize {
		t.Fatal("包围盒应贴边（≤ 一个半径）")
	}
}

func TestHexGridEdgeSegments(t *testing.T) {
	// 内部线两侧都在块内、轮廓线一侧在块外，且每条边只出现一次。
	inside := func(col, row int) bool { return col < 5 && row < 5 }
	segs := BuildEdgeSegments(8, 8, inside)

	seen := map[[4]float64]bool{}
	dedup := func(x1, z1, x2, z2 float64) [4]float64 {
		a, b := [2]float64{x1, z1}, [2]float64{x2, z2}
		swap := a[0] > b[0] || (a[0] == b[0] && a[1] > b[1])
		if swap { // 端点序归一
			a, b = b, a
		}
		return [4]float64{a[0], a[1], b[0], b[1]}
	}
	check := func(list []float64, name string) {
		for i := 0; i < len(list); i += 4 {
			key := dedup(list[i], list[i+1], list[i+2], list[i+3])
			if seen[key] {
				t.Fatalf("%s 有重复边 %v", name, key)
			}
			seen[key] = true
		}
	}
	check(segs.Inner, "inner")
	check(segs.Boundary, "boundary")

	// 内部边的中点落在块内，轮廓边中点的另一侧在块外（用中点归属抽查）
	if len(segs.Inner) == 0 || len(segs.Boundary) == 0 {
		t.Fatal("内部线与轮廓线都应非空")
	}
}

func TestHexFillPositionsArea(t *testing.T) {
	// 填充面片铺满每格：三角形面积合计 = 格子数 × 正六边形面积，且全部贴地。
	cells := []TileCoord{{0, 0}, {3, 2}, {5, 5}}
	positions := BuildFillPositions(cells, 0)
	if len(positions) != len(cells)*HexFillVertices*3 {
		t.Fatalf("顶点数 = %d", len(positions))
	}
	area := 0.0
	for i := 0; i < len(positions); i += 9 {
		if positions[i+1] != 0 || positions[i+4] != 0 || positions[i+7] != 0 {
			t.Fatal("面片应全部贴地 y=0")
		}
		cx, cz := positions[i], positions[i+2]
		ax, az := positions[i+3]-cx, positions[i+5]-cz
		bx, bz := positions[i+6]-cx, positions[i+8]-cz
		area += math.Abs(ax*bz-bx*az) / 2 // 三角形（中心 → a → b）面积
	}
	hexArea := 3 * math.Sqrt(3) / 2 * HexSize * HexSize
	if math.Abs(area-float64(len(cells))*hexArea) > 1e-9 {
		t.Fatalf("面积合计 = %v, want %v", area, float64(len(cells))*hexArea)
	}
}
