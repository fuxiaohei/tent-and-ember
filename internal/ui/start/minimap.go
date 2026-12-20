package start

import (
	"math"
	"strconv"
	"strings"

	"tiny-town-go/internal/sim"
)

// MiniMap（TS pages/start/MiniMap 的数据面）：某个种子的地块缩略图 SVG 文档——
// 每格一个六边形 polygon（填地形基础色、同色描边盖抗锯齿细缝），地块外沿一条
// 灰色边界线。数据是世界生成的纯函数组合，同一个种子永远同一张图。

// viewBoxOf 是取景：整帧铺满画布，六边形半宽 / 半高各留一点边（TS viewBoxOf）。
func viewBoxOf(frame sim.TileFrame) (x, y, w, h float64) {
	halfWidth := math.Sqrt(3) / 2
	width := math.Sqrt(3)*(float64(frame.Cols)-1+0.5) + 2*halfWidth
	height := 1.5*float64(frame.Rows-1) + 2
	return -halfWidth, -1, width, height
}

// f3 是 TS toFixed(3) 的口径（minimap 坐标三位小数）。
func f3(v float64) string { return strconv.FormatFloat(v, 'f', 3, 64) }

// MinimapSVG 生成缩略图 SVG 文档。
//
// displayWidth 是显示宽度（点）：core.ParseSVG 不认 vector-effect=non-scaling-stroke，
// 边界线的「1px」折算成用户单位线宽（viewBox 宽 / 显示宽）。
func MinimapSVG(seed uint32, terrainKind sim.TerrainKind, displayWidth float64) string {
	if !sim.IsTerrainKind(terrainKind) {
		terrainKind = sim.DefaultTerrain
	}
	frame := sim.GridFrame
	shape := sim.ShapeMap(frame, seed)
	terrain := sim.BuildTerrain(frame, shape.Inside, shape.Seed, sim.TerrainProfiles[terrainKind])
	inside := shape.InsideLookup()

	var b strings.Builder
	b.WriteString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="`)
	x, y, w, h := viewBoxOf(frame)
	b.WriteString(f3(x) + " " + f3(y) + " " + f3(w) + " " + f3(h))
	b.WriteString(`">`)

	// 地块格：六边形 polygon（fill = stroke = 地形基础色，盖细缝）
	for _, tile := range terrain.Tiles {
		center := sim.TileCenter(tile.Col, tile.Row)
		b.WriteString(`<polygon points="`)
		for i, corner := range sim.HexCorners {
			if i > 0 {
				b.WriteString(" ")
			}
			b.WriteString(f3(center.X+corner.X) + "," + f3(center.Z+corner.Z))
		}
		color := sim.TerrainColors[tile.Terrain]
		b.WriteString(`" fill="` + color + `" stroke="` + color + `" stroke-width="0.12"/>`)
	}

	// 外沿边界：邻居不在地块内的边；每条边只属于一块地，不重不漏（TS 同款）
	b.WriteString(`<path d="`)
	for _, tile := range terrain.Tiles {
		center := sim.TileCenter(tile.Col, tile.Row)
		for edge := 0; edge < 6; edge++ {
			near := sim.NeighborCoord(tile.Col, tile.Row, edge)
			if inside(near.Col, near.Row) {
				continue
			}
			a, c := sim.EdgeEndpoints(edge)
			b.WriteString("M" + f3(center.X+a.X) + "," + f3(center.Z+a.Z))
			b.WriteString("L" + f3(center.X+c.X) + "," + f3(center.Z+c.Z))
		}
	}
	// 1px 边界线：非缩放描边的等价折算（viewBox 宽 / 显示宽 = 每点的用户单位）
	strokeWidth := w / displayWidth
	b.WriteString(`" fill="none" stroke="#a1a1aa" stroke-width="` + f3(strokeWidth) + `" stroke-linecap="round"/>`)
	b.WriteString(`</svg>`)
	return b.String()
}

// MinimapFullSVG 完整 2×2 图（TS MiniMap full）：块 0（主岛）原色 + 外沿高亮，
// 其余块与补丁组级淡化。数据同 MinimapSVG 的纯函数组合（parcels 全图口径）。
func MinimapFullSVG(seed uint32, terrainKind sim.TerrainKind, displayWidth float64) string {
	if !sim.IsTerrainKind(terrainKind) {
		terrainKind = sim.DefaultTerrain
	}
	direction := sim.ExpansionOf(seed)
	geometry := sim.ParcelGeometryOf(seed, direction)
	owned := sim.ExpansionOrder(direction)
	parcelSet := sim.ParcelCells(geometry, owned)
	shape := sim.ParcelShape(seed, parcelSet)
	terrain := sim.BuildTerrain(shape.Frame, shape.Inside, shape.Seed, sim.TerrainProfiles[terrainKind])
	inside := shape.InsideLookup()
	var dimTiles []sim.TerrainTile
	// 焦点 = 块 0（主岛）的格集
	focus := geometry.Bases[0]

	var b strings.Builder
	b.WriteString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="`)
	x, y, w, h := viewBoxOf(shape.Frame)
	b.WriteString(f3(x) + " " + f3(y) + " " + f3(w) + " " + f3(h))
	b.WriteString(`">`)
	for _, tile := range terrain.Tiles {
		center := sim.TileCenter(tile.Col, tile.Row)
		key := sim.LocalKey(sim.GlobalFrame, tile.Col, tile.Row)
		dim := !focus.Contains(key)
		b.WriteString(`<polygon points="`)
		for i, corner := range sim.HexCorners {
			if i > 0 {
				b.WriteString(" ")
			}
			b.WriteString(f3(center.X+corner.X) + "," + f3(center.Z+corner.Z))
		}
		color := sim.TerrainColors[tile.Terrain]
		if dim {
			dimTiles = append(dimTiles, tile)
			continue
		}
		b.WriteString(`" fill="` + color + `" stroke="` + color + `" stroke-width="0.12"/>`)
	}
	// 非主岛组级淡化（TS <g opacity={0.3}>）：描边同色盖细缝
	if len(dimTiles) > 0 {
		b.WriteString(`<g opacity="0.3">`)
		for _, tile := range dimTiles {
			center := sim.TileCenter(tile.Col, tile.Row)
			b.WriteString(`<polygon points="`)
			for i, corner := range sim.HexCorners {
				if i > 0 {
					b.WriteString(" ")
				}
				b.WriteString(f3(center.X+corner.X) + "," + f3(center.Z+corner.Z))
			}
			color := sim.TerrainColors[tile.Terrain]
			b.WriteString(`" fill="` + color + `" stroke="` + color + `" stroke-width="0.12"/>`)
		}
		b.WriteString(`</g>`)
	}
	// 全图外沿 + 主岛高亮描边（focusOutline）
	strokeWidth := w / displayWidth
	b.WriteString(`<path d="` + outlinePath(shape.Frame, terrain.Tiles, inside) + `" fill="none" stroke="#a1a1aa" stroke-width="` + f3(strokeWidth) + `" stroke-linecap="round"/>`)
	b.WriteString(`<path d="` + outlinePath(shape.Frame, terrain.Tiles, func(col, row int) bool {
		return inside(col, row) && focus.Contains(sim.LocalKey(sim.GlobalFrame, col, row))
	}) + `" fill="none" stroke="#f59e0b" stroke-width="` + f3(strokeWidth*1.5) + `" stroke-linecap="round"/>`)
	b.WriteString(`</svg>`)
	return b.String()
}

// outlinePath 外沿边界：邻居不在集合内的边连成 M/L 段串（TS outlineOf）。
func outlinePath(frame sim.TileFrame, tiles []sim.TerrainTile, inSet func(col, row int) bool) string {
	var b strings.Builder
	for _, tile := range tiles {
		center := sim.TileCenter(tile.Col, tile.Row)
		for edge := 0; edge < 6; edge++ {
			near := sim.NeighborCoord(tile.Col, tile.Row, edge)
			if inSet(near.Col, near.Row) {
				continue
			}
			a, c := sim.EdgeEndpoints(edge)
			b.WriteString("M" + f3(center.X+a.X) + "," + f3(center.Z+a.Z))
			b.WriteString("L" + f3(center.X+c.X) + "," + f3(center.Z+c.Z))
		}
	}
	return b.String()
}
