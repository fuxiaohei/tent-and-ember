package render

// 描边与覆盖轮廓（P4.7）：选中格的六边环带 + 服务范围的虚线外沿。
// 两者都是「屏幕恒定粗细」的面带（bandWorld 按缩放折算世界宽度，缩放时屏幕上不变粗），
// TS `hexRingPositions` / `coverageOutline.buildCoverageOutline` 1:1。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// 选中描边（TS hexGridScene 的 SELECTED_*）。
const (
	selectedColor  = "#94a3b8"
	selectedBandPx = 3
	selectedY      = 0.022
	coverageColor  = "#7d8c76"
	coverageBandPx = 2
	coverageDashPx = 6
	coverageGapPx  = 4
	coverageY      = 0.018
)

// bandWorld 屏幕像素 → 世界单位；缩放变了就重算，描边在屏幕上永远这么粗。
func bandWorld(bandPx float64, zoom float64) float64 {
	return bandPx / (pixelsPerUnit * zoom)
}

// hexRingPositions 一格的六边环带（TS hexRingPositions）：外圈两三角 × 6 边。
func hexRingPositions(band, y float64) []float32 {
	halfBand := band / 2 / math.Cos(math.Pi/6)
	radiusOf := func(scale float64) [6]sim.HexPoint {
		var out [6]sim.HexPoint
		for i, corner := range sim.HexCorners {
			out[i] = sim.HexPoint{X: corner.X * scale, Z: corner.Z * scale}
		}
		return out
	}
	size := float64(sim.HexSize)
	outer := radiusOf((size + halfBand) / size)
	inner := radiusOf((size - halfBand) / size)

	var positions []float32
	for corner := 0; corner < 6; corner++ {
		next := (corner + 1) % 6
		a, b := outer[corner], outer[next]
		c, d := inner[next], inner[corner]
		positions = append(positions,
			float32(a.X), float32(y), float32(a.Z),
			float32(b.X), float32(y), float32(b.Z),
			float32(c.X), float32(y), float32(c.Z))
		positions = append(positions,
			float32(a.X), float32(y), float32(a.Z),
			float32(c.X), float32(y), float32(c.Z),
			float32(d.X), float32(y), float32(d.Z))
	}
	return positions
}

// pushDashes 一条边上的虚线：piece 长、gap 隔开，两端与边端对齐。
// 段数取整后再等分，短边至少一段，不会剩半截（TS pushDashes）。
func pushDashes(positions *[]float32, fromX, fromZ, toX, toZ, band, dash, gap, y float64) {
	dx, dz := toX-fromX, toZ-fromZ
	length := math.Hypot(dx, dz)
	if !(length > 0) {
		return
	}
	count := int(math.Max(1, math.Round(length/(dash+gap))))
	piece := (length - float64(count-1)*gap) / float64(count)
	ux, uz := dx/length, dz/length
	halfBand := band / 2
	nx, nz := -uz*halfBand, ux*halfBand
	for index := 0; index < count; index++ {
		start := float64(index) * (piece + gap)
		end := start + piece
		x0, z0 := fromX+ux*start, fromZ+uz*start
		x1, z1 := fromX+ux*end, fromZ+uz*end
		*positions = append(*positions,
			float32(x0+nx), float32(y), float32(z0+nz),
			float32(x1+nx), float32(y), float32(z1+nz),
			float32(x1-nx), float32(y), float32(z1-nz),
			float32(x0+nx), float32(y), float32(z0+nz),
			float32(x1-nx), float32(y), float32(z1-nz),
			float32(x0-nx), float32(y), float32(z0-nz))
	}
}

// buildCoverageOutline 范围外沿的虚线位置数组（TS buildCoverageOutline）：
// 只画「范围与范围外」之间的边，一圈下来就是范围的外沿。
func buildCoverageOutline(cells []sim.TileCoord, band, dash, gap, y float64) []float32 {
	region := map[string]bool{}
	for _, cell := range cells {
		region[sim.TileKey(cell)] = true
	}
	var positions []float32
	for _, cell := range cells {
		center := sim.TileCenter(cell.Col, cell.Row)
		for edge := 0; edge < 6; edge++ {
			if region[sim.TileKey(sim.NeighborCoord(cell.Col, cell.Row, edge))] {
				continue
			}
			from, to := sim.EdgeEndpoints(edge)
			pushDashes(&positions,
				center.X+from.X, center.Z+from.Z,
				center.X+to.X, center.Z+to.Z,
				band, dash, gap, y)
		}
	}
	return positions
}

// hexRGB "#rrggbb" → sRGB 0~1（上传前再转线性）。
func hexRGB(hex string) [3]float64 {
	if len(hex) != 7 || hex[0] != '#' {
		return [3]float64{1, 1, 1}
	}
	parse := func(at int) float64 {
		v := func(c byte) float64 {
			switch {
			case c >= '0' && c <= '9':
				return float64(c - '0')
			case c >= 'a' && c <= 'f':
				return float64(c-'a') + 10
			default:
				return float64(c-'A') + 10
			}
		}
		return (v(hex[at])*16 + v(hex[at+1])) / 255
	}
	return [3]float64{parse(1), parse(3), parse(5)}
}

// fillSolidColor 逐顶点填一个纯色（描边 / 覆盖虚线的色流）。
func fillSolidColor(positions []float32, rgb [3]float64) []float32 {
	out := make([]float32, 0, len(positions))
	for i := 0; i < len(positions)/3; i++ {
		out = append(out, float32(rgb[0]), float32(rgb[1]), float32(rgb[2]))
	}
	return out
}
