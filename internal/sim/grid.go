package sim

// 网格常量与几何构建（TS core/hex/grid 1:1）：只产出坐标数组。

// GridFrame 是网格帧（生成期与测试共用的局部坐标空间）。
var GridFrame = TileFrame{Cols: GridCols, Rows: GridRows}

// GridCells 返回帧内全部格子（行优先）。
func GridCells(cols, rows int) []TileCoord {
	cells := make([]TileCoord, 0, cols*rows)
	for row := 0; row < rows; row++ {
		for col := 0; col < cols; col++ {
			cells = append(cells, TileCoord{Col: col, Row: row})
		}
	}
	return cells
}

// EdgeSegments 是网格线分组：每条边 4 个数（x1, z1, x2, z2）。
type EdgeSegments struct {
	Inner    []float64
	Boundary []float64
}

// BuildEdgeSegments 构建网格线（只输出地块格子的边）。
func BuildEdgeSegments(cols, rows int, isInside func(col, row int) bool) EdgeSegments {
	var segs EdgeSegments
	frame := TileFrame{Cols: cols, Rows: rows}

	for row := 0; row < rows; row++ {
		for col := 0; col < cols; col++ {
			if !isInside(col, row) {
				continue
			}
			center := TileCenter(col, row)
			for edge := 0; edge < 6; edge++ {
				neighbor := NeighborCoord(col, row, edge)
				neighborInside := InFrame(frame, neighbor.Col, neighbor.Row) && isInside(neighbor.Col, neighbor.Row)
				if neighborInside && edge >= 3 {
					continue
				}
				from, to := EdgeEndpoints(edge)
				dst := &segs.Boundary
				if neighborInside {
					dst = &segs.Inner
				}
				*dst = append(*dst,
					center.X+from.X, center.Z+from.Z,
					center.X+to.X, center.Z+to.Z,
				)
			}
		}
	}
	return segs
}

// HexFillVertices 是一格面片的顶点数：6 个三角形 × 3 个顶点。
const HexFillVertices = 18

// BuildFillPositions 构建六边形面片位置数组（每格中心扇形拆 6 个三角形）。
func BuildFillPositions(cells []TileCoord, y float64) []float64 {
	var positions []float64
	for _, cell := range cells {
		center := TileCenter(cell.Col, cell.Row)
		for corner := 0; corner < 6; corner++ {
			a := HexCorners[corner]
			b := HexCorners[(corner+1)%6]
			positions = append(positions,
				center.X, y, center.Z,
				center.X+a.X, y, center.Z+a.Z,
				center.X+b.X, y, center.Z+b.Z,
			)
		}
	}
	return positions
}
