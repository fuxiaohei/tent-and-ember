package sim

import (
	"math"
	"strconv"
)

// 六边形坐标（尖朝上，odd-r 偏移；TS core/hex/coords 1:1）。只做纯数学。

// HexSize 是六边形外接圆半径（世界单位）。
const HexSize = 1

// HexPoint 是世界坐标点（x, z 平面）。
type HexPoint struct {
	X float64
	Z float64
}

// TileCoord 是格子坐标。
type TileCoord struct {
	Col int `json:"col"`
	Row int `json:"row"`
}

// TileFrame 是矩形网格尺寸（局部坐标 0..Cols-1 / 0..Rows-1）。
type TileFrame struct {
	Cols int `json:"cols"`
	Rows int `json:"rows"`
}

// SameCoord 判断两个坐标是不是同一格（nil 视为空）。
func SameCoord(a, b *TileCoord) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Col == b.Col && a.Row == b.Row
}

// TileKey 是坐标键：`${col},${row}`。
func TileKey(c TileCoord) string {
	return itoa2(c.Col) + "," + itoa2(c.Row)
}

// itoa2 是键拼接用的整数转字符串（TileKey 的 `${col},${row}`）。
// 全 int 值域安全：坏档坐标可为任意整数，原固定 8 字节小缓冲在 ≥1e8 时越界
// panic（P2 review 修复），strconv 与 JS 数字转字符串对整数同形。
func itoa2(v int) string {
	return strconv.FormatInt(int64(v), 10)
}

// HexCorners 是六边形的 6 个角（30° + 60°i；角 4 朝 -z，尖朝上）。
// 值是 TS `core/hex/coords` 的 HEX_CORNERS 逐位字面（JS Math.cos/sin(π/6+π/3·i)）——
// Go math.Cos 与 JS Math.cos 有 ulp 差，几何输入不逐位一致会让 fakeTri 的 hint 翻法线
// 在「理论 dot=0」的竖直面上分支分岔（P9.3 ③ 对拍差异的根因），角点必须与 TS 同源逐位。
var HexCorners = [6]HexPoint{
	{X: 0.8660254037844387, Z: 0.49999999999999994},
	{X: 6.123233995736766e-17, Z: 1},
	{X: -0.8660254037844385, Z: 0.5000000000000003},
	{X: -0.8660254037844388, Z: -0.4999999999999997},
	{X: -1.8369701987210297e-16, Z: -1},
	{X: 0.8660254037844384, Z: -0.5000000000000004},
}

// NeighborEven 是偶数行的邻居偏移：0=E, 1=SE, 2=SW, 3=W, 4=NW, 5=NE。
var NeighborEven = [6][2]int{
	{1, 0}, {0, 1}, {-1, 1}, {-1, 0}, {-1, -1}, {0, -1},
}

// NeighborOdd 是奇数行的邻居偏移。
var NeighborOdd = [6][2]int{
	{1, 0}, {1, 1}, {0, 1}, {-1, 0}, {0, -1}, {1, -1},
}

// EdgeEndpoints 返回第 i 条边的两个端点（角 i-1 与角 i）。
func EdgeEndpoints(edgeIndex int) (HexPoint, HexPoint) {
	return HexCorners[(edgeIndex+5)%6], HexCorners[edgeIndex%6]
}

// NeighborCoord 返回某条边另一侧的格子（可能越界）。
func NeighborCoord(col, row, edgeIndex int) TileCoord {
	offsets := NeighborEven
	if row%2 != 0 {
		offsets = NeighborOdd
	}
	dc, dr := offsets[edgeIndex][0], offsets[edgeIndex][1]
	return TileCoord{Col: col + dc, Row: row + dr}
}

// TileCenter 返回世界坐标（奇数行右移半个格宽；不做居中）。
func TileCenter(col, row int) HexPoint {
	return HexPoint{
		X: HexSize * math.Sqrt(3) * (float64(col) + 0.5*float64(row&1)),
		Z: HexSize * 1.5 * float64(row),
	}
}

// TileAt 是世界坐标 → 格子坐标（TileCenter 的逆运算；轴向 → cube 取整）。
func TileAt(x, z float64) TileCoord {
	r := z / (1.5 * HexSize)
	q := x/(math.Sqrt(3)*HexSize) - r/2
	y := -q - r
	roundedQ := jsRound(q)
	roundedY := jsRound(y)
	roundedR := jsRound(r)
	dq := math.Abs(roundedQ - q)
	dy := math.Abs(roundedY - y)
	dr := math.Abs(roundedR - r)
	if dq > dy && dq > dr {
		roundedQ = -roundedY - roundedR
	} else if dy > dr {
		roundedY = -roundedQ - roundedR
	} else {
		roundedR = -roundedQ - roundedY
	}
	// 轴向 → odd-r 偏移；负零归成零（JS -0 归一，int 下自然成立）
	row := int(roundedR)
	if roundedR == 0 {
		row = 0
	}
	col := int(roundedQ) + (row-(row&1))/2
	if col == 0 {
		col = 0
	}
	return TileCoord{Col: col, Row: row}
}

// TileAtFramePoint 是世界坐标 → 帧内格子；帧外返回 false。
func TileAtFramePoint(frame TileFrame, x, z float64) (TileCoord, bool) {
	coord := TileAt(x, z)
	if !InFrame(frame, coord.Col, coord.Row) {
		return TileCoord{}, false
	}
	return coord, true
}

// InFrame 是帧内判定。
func InFrame(frame TileFrame, col, row int) bool {
	return col >= 0 && col < frame.Cols && row >= 0 && row < frame.Rows
}

// Neighbors 返回一格的六个邻居（可能越界）。
func Neighbors(col, row int) [6]TileCoord {
	var out [6]TileCoord
	for edge := 0; edge < 6; edge++ {
		out[edge] = NeighborCoord(col, row, edge)
	}
	return out
}

// HexDistance 是两格之间的六边形距离（odd-r → 轴向 → cube 距离）。
func HexDistance(a, b TileCoord) int {
	aq := a.Col - (a.Row-(a.Row&1))/2
	bq := b.Col - (b.Row-(b.Row&1))/2
	ar, br := a.Row, b.Row
	return (absInt(aq-bq) + absInt(ar-br) + absInt(aq+ar-bq-br)) / 2
}

// hexDistanceF 是浮点坐标的六边形距离（湖心评分用浮点重心；JS 的 row&1
// 对小数先 ToInt32 截断，语义逐运算对齐）。
func hexDistanceF(aCol, aRow, bCol, bRow float64) float64 {
	aq := aCol - (aRow-float64(int32(aRow)&1))/2
	bq := bCol - (bRow-float64(int32(bRow)&1))/2
	return (math.Abs(aq-bq) + math.Abs(aRow-bRow) + math.Abs(aq+aRow-bq-bRow)) / 2
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

// LocalKey 是帧内局部键：`row * cols + col`。
func LocalKey(frame TileFrame, col, row int) int32 {
	return int32(row*frame.Cols + col)
}

// DecodeLocalKey 是局部键 → 坐标。
func DecodeLocalKey(frame TileFrame, key int32) TileCoord {
	k := int(key)
	return TileCoord{Col: k % frame.Cols, Row: k / frame.Cols}
}

// LargestComponent 只保留键集合里的最大六连通块（平局取先发现的块，
// 依赖集合迭代序 = 插入序，与 TS Set 一致）。
func LargestComponent(cells *ordSet, frame TileFrame) *ordSet {
	best := newOrdSet()
	seen := newOrdSet()
	for _, start := range cells.iter() {
		if seen.has2(start) {
			continue
		}
		group := newOrdSet()
		group.add(start)
		queue := []int32{start}
		seen.add(start)
		for len(queue) > 0 {
			key := queue[len(queue)-1]
			queue = queue[:len(queue)-1]
			coord := DecodeLocalKey(frame, key)
			for _, n := range Neighbors(coord.Col, coord.Row) {
				// 越界邻居的局部键会折回帧内的另一行，必须先排除
				if !InFrame(frame, n.Col, n.Row) {
					continue
				}
				nKey := LocalKey(frame, n.Col, n.Row)
				if !cells.has2(nKey) || seen.has2(nKey) {
					continue
				}
				seen.add(nKey)
				group.add(nKey)
				queue = append(queue, nKey)
			}
		}
		if group.len() > best.len() {
			best = group
		}
	}
	return best
}

// FrameRect 是帧的世界矩形。
type FrameRect struct {
	MinX, MaxX, MinZ, MaxZ float64
}

// FrameRectOf 计算帧的世界矩形（遮罩纹理与云带对齐用）。
func FrameRectOf(frame TileFrame) FrameRect {
	halfWidth := (HexSize * math.Sqrt(3)) / 2
	maxCenterX := math.Sqrt(3) * HexSize * (float64(frame.Cols-1) + bOr(frame.Rows > 1, 0.5, 0))
	return FrameRect{
		MinX: -halfWidth,
		MaxX: maxCenterX + halfWidth,
		MinZ: -HexSize,
		MaxZ: 1.5*HexSize*float64(frame.Rows-1) + HexSize,
	}
}

func bOr(cond bool, a, b float64) float64 {
	if cond {
		return a
	}
	return b
}

// GridBounds 是网格整体的世界包围盒。
type GridBounds struct {
	Center HexPoint
	Width  float64
	Depth  float64
}

// GridBoundsOf 计算网格的世界包围盒。
func GridBoundsOf(cols, rows int, hexSize float64) GridBounds {
	return GridBounds{
		Center: HexPoint{
			X: hexSize * math.Sqrt(3) * ((float64(cols)-1)/2 + 0.25),
			Z: hexSize * 1.5 * ((float64(rows) - 1) / 2),
		},
		Width: hexSize * math.Sqrt(3) * (float64(cols) + 0.5),
		Depth: hexSize*1.5*float64(rows-1) + 2*hexSize,
	}
}
