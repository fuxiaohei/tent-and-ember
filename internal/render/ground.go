package render

// ground.go：地面层的几何与颜色构建（TS render/sceneGround.ts 的 CPU 段）。
//
// 每格一条顶点色的地面填充 + 水格一张湖面（波光 / 翻色参数逐顶点）+ 网格线两组线段；
// 颜色是「按季现算」（colorOf × 微噪）的两份顶点色（now / next），换季只重写颜色缓冲。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// lineLayerY 是线层的 y：压在地面之上（TS models/layers.ts LINE_LAYER_Y）。
const lineLayerY = 0.01

// 显形参数（TS reveal.ts）：淡入带宽与全显进度。
const (
	revealFade = 0.08
	revealFull = 1 + revealFade
)

// fillRevealOrders 给每格 18 个顶点算显形序（TS reveal.attach 按格心/顶点位置查）。
func fillRevealOrders(cells []sim.TileCoord, revealOf func(x, z float64) float64) []float32 {
	out := make([]float32, 0, len(cells)*sim.HexFillVertices)
	for _, cell := range cells {
		order := -1.0
		if revealOf != nil {
			center := sim.TileCenter(cell.Col, cell.Row)
			order = revealOf(center.X, center.Z)
		}
		for vertex := 0; vertex < sim.HexFillVertices; vertex++ {
			out = append(out, float32(order))
		}
	}
	return out
}

// lineRevealOrders 给线段面带逐顶点算显形序（每段 6 顶点取线段中点）。
func lineRevealOrders(segments []float64, revealOf func(x, z float64) float64) []float32 {
	out := make([]float32, 0, len(segments)/4*6)
	for index := 0; index+3 < len(segments); index += 4 {
		order := -1.0
		if revealOf != nil {
			mx := (segments[index] + segments[index+2]) * 0.5
			mz := (segments[index+1] + segments[index+3]) * 0.5
			order = revealOf(mx, mz)
		}
		for vertex := 0; vertex < 6; vertex++ {
			out = append(out, float32(order))
		}
	}
	return out
}

// fillPositions 是格子的面片顶点（y = 0，TS buildFillPositions）。
func fillPositions(cells []sim.TileCoord) []float32 {
	values := sim.BuildFillPositions(cells, 0)
	out := make([]float32, len(values))
	for index, value := range values {
		out[index] = float32(value)
	}
	return out
}

// fillColorsFunc 是「某一季的填充色」：每格 18 个顶点同色（地形色 × 微噪，TS fillColors）。
// terrainOf 是格子的地形查询（TS `tiles.get(cell)?.terrain ?? 'flat'`）。
func fillColorsFunc(palette *terrainPalette, terrainOf func(sim.TileCoord) sim.Terrain, cells []sim.TileCoord, seed uint32) func(sim.SeasonKind) []float32 {
	return func(season sim.SeasonKind) []float32 {
		out := make([]float32, 0, len(cells)*sim.HexFillVertices*3)
		for _, cell := range cells {
			color := palette.colorOf(terrainOf(cell), cell.Col, cell.Row, seed, season)
			jitter := groundJitter(cell.Col, cell.Row, seed)
			for vertex := 0; vertex < sim.HexFillVertices; vertex++ {
				out = append(out,
					float32(color[0]*jitter),
					float32(color[1]*jitter),
					float32(color[2]*jitter))
			}
		}
		return out
	}
}

// packLakeAttrs 打包湖面的逐顶点参数：shimmerPhase / shimmerRate / flipPhase / flipRate（16B/顶点）。
func packLakeAttrs(cells []sim.TileCoord, seed uint32, terrainOf func(sim.TileCoord) sim.Terrain) []float32 {
	shimmerPhase, shimmerRate := buildLakeShimmerAttributes(cells, seed)
	flipPhase, flipRate := buildLakeFlipAttributes(cells, seed, func(cell sim.TileCoord) bool {
		return terrainOf(cell) == sim.TerrainLake
	})
	out := make([]float32, 0, len(cells)*sim.HexFillVertices*4)
	for vertex := range shimmerPhase {
		out = append(out,
			float32(shimmerPhase[vertex]),
			float32(shimmerRate[vertex]),
			float32(flipPhase[vertex]),
			float32(flipRate[vertex]))
	}
	return out
}

// lineQuads 是线段表 → 屏幕 1px 面带的顶点（每段 2 个三角形，每顶点 pos + dir + side，28B）。
// segments 是每条边 4 个数（x1, z1, x2, z2，TS buildEdgeSegments 同式）。
func lineQuads(segments []float64) []float32 {
	out := make([]float32, 0, len(segments)/4*6*7)
	for index := 0; index+3 < len(segments); index += 4 {
		ax, az := segments[index], segments[index+1]
		bx, bz := segments[index+2], segments[index+3]
		dx, dz := bx-ax, bz-az
		length := math.Sqrt(dx*dx + dz*dz)
		dx, dz = dx/length, dz/length
		vertex := func(x, z float64, side float64) {
			out = append(out,
				float32(x), lineLayerY, float32(z),
				float32(dx), 0, float32(dz),
				float32(side))
		}
		// 三角形 (a-, a+, b+) / (a-, b+, b-)；正反面都画（CullNone）
		vertex(ax, az, -1)
		vertex(ax, az, 1)
		vertex(bx, bz, 1)
		vertex(ax, az, -1)
		vertex(bx, bz, 1)
		vertex(bx, bz, -1)
	}
	return out
}
