package sim

import (
	"math"
	"slices"
)

// 地图形状（TS core/hex/mapShape 1:1）：极坐标半径场 + 多尺度噪声 + top-K，
// 产出一块不规则、连通的地块。纯函数，无随机。

// 形状调参区（改轮廓先动这里）。
const (
	MapShapeLobeAmp         = 0.65 // 低频大瓣
	MapShapeEdgeAmp         = 0.22 // 中频边缘起伏
	MapShapeRadialWiggleAmp = 0.06 // 逐格径向起伏
	MapShapeDetailAmp       = 0.02

	MapShapeMinRadiusScale  = 0.35
	MapShapeSuperellipseP   = 3.5
	MapShapeMaxDist         = 0.99
	MapShapeEdgeMarginStart = 0.86
	MapShapeEdgeMarginK     = 8

	MapShapeCleanupPasses = 4
)

// MapShapeAreaFraction 是地块占帧面积的比例区间。
var MapShapeAreaFraction = [2]float64{0.6, 0.7}

// 形状各域盐值。
const (
	MapShapeFractionSalt = 0x9e3779b9
	MapShapeLobeSalt     = 0x51ed270b
	MapShapeEdgeSalt     = 0x85ebca6b
	MapShapeWiggleSalt   = 0x27d4eb2f
	MapShapeDetailSalt   = 0xc2b2ae35
)

type noiseField struct {
	freq             float64
	offsetX, offsetY float64
	salt             uint32
}

// 角向场喂 cos/sin，wiggle/detail 喂格子坐标。
var (
	mapShapeLobeField   = noiseField{1.7, 4.2, 9.1, MapShapeLobeSalt}
	mapShapeEdgeField   = noiseField{4.5, 7.7, 2.9, MapShapeEdgeSalt}
	mapShapeWiggleField = noiseField{0.24, 2.4, 6.8, MapShapeWiggleSalt}
	mapShapeDetailField = noiseField{0.41, 11.3, 3.1, MapShapeDetailSalt}
)

func fieldNoise(field noiseField, x, y float64, seed uint32) float64 {
	return ValueNoise(x*field.freq+field.offsetX, y*field.freq+field.offsetY, seed^field.salt)
}

// MapShape 是地块形状生成的结果。
type MapShape struct {
	Seed  uint32
	Frame TileFrame
	// Inside 是地块格子的帧内局部键（插入序语义同 TS Set）。
	Inside *ordSet
	// Cells 是地块格子（行优先）。
	Cells []TileCoord
}

// TileCountForSeed 返回某 seed 的目标地块格数。
func TileCountForSeed(seed uint32, frame TileFrame) int {
	area := frame.Cols * frame.Rows
	min, max := MapShapeAreaFraction[0], MapShapeAreaFraction[1]
	minCount := jsRound(float64(area) * min)
	maxCount := jsRound(float64(area) * max)
	return int(minCount) + int(math.Floor(HashUnit(seed, MapShapeFractionSalt)*float64(int(maxCount)-int(minCount)+1)))
}

type cellMetric struct {
	nx, ny float64
	r      float64
	dist   float64
}

func cellMetricOf(frame TileFrame, col, row int) cellMetric {
	nx := (float64(col)/float64(frame.Cols-1))*2 - 1
	ny := (float64(row)/float64(frame.Rows-1))*2 - 1
	return cellMetric{
		nx: nx,
		ny: ny,
		r:  math.Hypot(nx, ny),
		dist: math.Pow(
			math.Pow(math.Abs(nx), MapShapeSuperellipseP)+math.Pow(math.Abs(ny), MapShapeSuperellipseP),
			1/MapShapeSuperellipseP,
		),
	}
}

// shapeScore 是形状分：越小越可能成为地块。
func shapeScore(metric cellMetric, col, row int, seed uint32) float64 {
	nx, ny, r, dist := metric.nx, metric.ny, metric.r, metric.dist
	angle := math.Atan2(ny, nx)
	cos := math.Cos(angle)
	sin := math.Sin(angle)

	lobe := fieldNoise(mapShapeLobeField, cos, sin, seed) - 0.5
	edge := fieldNoise(mapShapeEdgeField, cos, sin, seed) - 0.5
	radialWiggle := fieldNoise(mapShapeWiggleField, float64(col), float64(row), seed) - 0.5
	detail := fieldNoise(mapShapeDetailField, float64(col), float64(row), seed) - 0.5

	radiusScale := math.Max(
		MapShapeMinRadiusScale,
		1+MapShapeLobeAmp*lobe*2+MapShapeEdgeAmp*edge*2+MapShapeRadialWiggleAmp*radialWiggle*2,
	)
	margin := math.Max(0, dist-MapShapeEdgeMarginStart)

	return r/radiusScale + MapShapeEdgeMarginK*margin*margin + MapShapeDetailAmp*detail
}

// cleanShape 是形态学清理：去单格尖刺、填单格空洞。
func cleanShape(inside *ordSet, frame TileFrame) *ordSet {
	current := inside.clone()
	for pass := 0; pass < MapShapeCleanupPasses; pass++ {
		var remove []int32
		var add []int32
		for row := 0; row < frame.Rows; row++ {
			for col := 0; col < frame.Cols; col++ {
				key := LocalKey(frame, col, row)
				count := LandNeighborCount(frame, current, TileCoord{Col: col, Row: row})
				if current.has2(key) {
					if count <= 1 {
						remove = append(remove, key)
					}
				} else if count >= 5 {
					add = append(add, key)
				}
			}
		}
		if len(remove) == 0 && len(add) == 0 {
			break
		}
		next := current.clone()
		for _, key := range remove {
			next.delete(key)
		}
		for _, key := range add {
			next.add(key)
		}
		current = next
	}
	return current
}

// trimShape 超出上限时从边缘拿掉几格（不破坏连通性）。
func trimShape(inside *ordSet, frame TileFrame, max int) *ordSet {
	if inside.len() <= max {
		return inside.clone()
	}
	current := inside.clone()
	byEdge := current.iter()
	slices.SortStableFunc(byEdge, func(a, b int32) int {
		ca, cb := DecodeLocalKey(frame, a), DecodeLocalKey(frame, b)
		aN := LandNeighborCount(frame, current, ca)
		bN := LandNeighborCount(frame, current, cb)
		if aN != bN {
			return aN - bN
		}
		return int(b - a) // 键降序
	})

	for _, key := range byEdge {
		if current.len() <= max {
			break
		}
		if !current.has2(key) {
			continue
		}
		coord := DecodeLocalKey(frame, key)
		// 只削凸出的边缘格，避免把窄地峡或尖刺削出新毛刺
		if LandNeighborCount(frame, current, coord) < 3 {
			continue
		}
		current.delete(key)
		if LargestComponent(current, frame).len() != current.len() {
			current.add(key)
		}
	}
	return current
}

type shapeCandidate struct {
	key   int32
	score float64
}

// growShape 低于下限时优先补与地块相邻、分数最好的格子。
func growShape(inside *ordSet, frame TileFrame, candidates []shapeCandidate, min int) *ordSet {
	if inside.len() >= min {
		return inside.clone()
	}
	current := inside.clone()

	addWhileBelow := func(minNeighbors int) {
		for _, candidate := range candidates {
			if current.len() >= min {
				return
			}
			if current.has2(candidate.key) {
				continue
			}
			coord := DecodeLocalKey(frame, candidate.key)
			if LandNeighborCount(frame, current, coord) < minNeighbors {
				continue
			}
			current.add(candidate.key)
		}
	}

	addWhileBelow(2)
	addWhileBelow(1)
	return current
}

// ShapeMap 在帧内生成一块地块。
func ShapeMap(frame TileFrame, seed uint32) MapShape {
	target := TileCountForSeed(seed, frame)
	var candidates []shapeCandidate
	for row := 0; row < frame.Rows; row++ {
		for col := 0; col < frame.Cols; col++ {
			metric := cellMetricOf(frame, col, row)
			// 外圈不打地块：留出帧边缘
			if metric.dist > MapShapeMaxDist {
				continue
			}
			candidates = append(candidates, shapeCandidate{
				key:   LocalKey(frame, col, row),
				score: shapeScore(metric, col, row, seed),
			})
		}
	}
	// JS sort 稳定：平局按候选生成序（行优先）——用 SortStableFunc 对齐。
	slices.SortStableFunc(candidates, func(a, b shapeCandidate) int {
		switch {
		case a.score < b.score:
			return -1
		case a.score > b.score:
			return 1
		}
		return 0
	})

	raw := newOrdSet()
	for _, c := range candidates[:min(target, len(candidates))] {
		raw.add(c.key)
	}
	inside := LargestComponent(cleanShape(raw, frame), frame)
	inside = trimShape(inside, frame, target)
	inside = growShape(inside, frame, candidates, target)

	var cells []TileCoord
	for row := 0; row < frame.Rows; row++ {
		for col := 0; col < frame.Cols; col++ {
			if inside.has2(LocalKey(frame, col, row)) {
				cells = append(cells, TileCoord{Col: col, Row: row})
			}
		}
	}

	return MapShape{Seed: seed, Frame: frame, Inside: inside, Cells: cells}
}

// InsideLookup 返回地块归属查询（帧外一律 false）。
func (s *MapShape) InsideLookup() func(col, row int) bool {
	return func(col, row int) bool {
		return InFrame(s.Frame, col, row) && s.Inside.has2(LocalKey(s.Frame, col, row))
	}
}

// ShapeBounds 返回地块整体的世界包围盒（取景用）。
func (s *MapShape) ShapeBounds() GridBounds {
	if len(s.Cells) == 0 {
		return GridBounds{Center: HexPoint{}, Width: 0, Depth: 0}
	}
	minX, maxX := math.Inf(1), math.Inf(-1)
	minZ, maxZ := math.Inf(1), math.Inf(-1)
	for _, cell := range s.Cells {
		center := TileCenter(cell.Col, cell.Row)
		minX = math.Min(minX, center.X)
		maxX = math.Max(maxX, center.X)
		minZ = math.Min(minZ, center.Z)
		maxZ = math.Max(maxZ, center.Z)
	}
	return GridBounds{
		Center: HexPoint{X: (minX + maxX) / 2, Z: (minZ + maxZ) / 2},
		Width:  maxX - minX + math.Sqrt(3)*HexSize,
		Depth:  maxZ - minZ + 2*HexSize,
	}
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
