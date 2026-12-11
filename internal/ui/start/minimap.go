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
