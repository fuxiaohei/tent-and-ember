package render

// tileparts.go（P9.3）：地形素材的零件画法（TS models/terrain/tileParts.ts 1:1）——
// 草皮台 / 水面台 / 土岸 / 碎石 / 石板 / 苔 / 蘑菇 / 土块 / 水面，都是贴在一格地表上的小件。
// 吃风的件（草叶 / 花茎 / 花头）记成实例（bladeModel），不动的件烘顶点、风摆属性整段 0。

import (
	"math"

	"tiny-town-go/internal/sim"
)

// TERRAIN_TOP_Y 草皮台的台面高度：细节都立在它上面，侧壁从它落到 y=0。
const TERRAIN_TOP_Y = 0.022

// TAU 整圆（kit/geometry 的 TAU）。
const TAU = math.Pi * 2

// HexCorners 六边形 6 个角（sim.HexCorners 的 xz 便捷别名）。
var HexCorners = func() [6][2]float64 {
	var out [6][2]float64
	for i, c := range sim.HexCorners {
		out[i] = [2]float64{c.X, c.Z}
	}
	return out
}()

// waterCut 水面沉在台面下的份额：0 = 与台面平，1 = 沉到台底。
const waterCut = 0.545

// WaterLevelOf 一份台面高度对应的水面高度。
func WaterLevelOf(top float64) float64 { return top * (1 - waterCut) }

// TileSway 吃风的那几段顶点：柔度 0 钉死、1 摆最开，逐顶点一份。
type TileSway struct {
	Flex  []float64
	Phase []float64
	Amp   []float64
	Rate  []float64
}

// TileCtx 一个零件的画写现场：数组、实例记录、色板与随机流种子。
type TileCtx struct {
	Positions []float32
	Colors    []float32
	Sway      TileSway
	WaterMix  []float32 // 波光标记：1 = 这个顶点是水面
	Blades    []BladeInstance
	Heads     []HeadInstance
	Palette   TerrainTileColors
	Surface   [2][3]float64 // 地表主体色：[浅，深] 两档出斑驳
	Seed      float64
}

// tileTint 雪盖混色：weight 是这个面吃雪的份额（顶面大、侧面小）。
func tileTint(palette TerrainTileColors, color [3]float64, weight float64) [3]float64 {
	if palette.Snow <= 0 {
		return color
	}
	snow := hexLinear("#eef2f4") // kit/palette 的 PALETTE.snow
	k := palette.Snow * weight
	return [3]float64{
		color[0] + (snow[0]-color[0])*k,
		color[1] + (snow[1]-color[1])*k,
		color[2] + (snow[2]-color[2])*k,
	}
}

// tilePushTri 一段带光照的三角形（kit/light 默认 tri = makeShading(0.64, 0.42)）。
func tilePushTri(positions, colors []float32, a, b, c [3]float64, base [3]float64, bias float64, hint [3]float64) ([]float32, []float32) {
	return fakeTri(0.64, 0.42, positions, colors, a, b, c, base, bias, &hint)
}

// tilePushQuad 一段带光照的四边形（kit/light quadSide = tri(b0,t0,t1) + tri(b0,t1,b1)）。
func tilePushQuad(positions, colors []float32, b0, b1, t1, t0 [3]float64, base [3]float64, bias float64, hint [3]float64) ([]float32, []float32) {
	positions, colors = tilePushTri(positions, colors, b0, t0, t1, base, bias, hint)
	return tilePushTri(positions, colors, b0, t1, b1, base, bias, hint)
}

// pushStill 一段不动的顶点：柔度整段 0；water 是波光标记。
func pushStill(ctx *TileCtx, from, to int, water float32) {
	if to < 0 {
		to = len(ctx.Positions) / 3
	}
	for vertex := from; vertex < to; vertex++ {
		ctx.Sway.Flex = append(ctx.Sway.Flex, 0)
		ctx.Sway.Phase = append(ctx.Sway.Phase, 0)
		ctx.Sway.Amp = append(ctx.Sway.Amp, 0)
		ctx.Sway.Rate = append(ctx.Sway.Rate, 0)
		ctx.WaterMix = append(ctx.WaterMix, water)
	}
}

// tileMottle 台面色：底色混一点深档、明度微抖，破大平面的死平。
func tileMottle(surface, surfaceDeep [3]float64, seed, bias, lerpK, mulLo, mulSpan float64) [3]float64 {
	mix := wobble(bias, seed) * lerpK
	mul := mulLo + wobble(bias+9, seed)*mulSpan
	out := [3]float64{
		surface[0] + (surfaceDeep[0]-surface[0])*mix,
		surface[1] + (surfaceDeep[1]-surface[1])*mix,
		surface[2] + (surfaceDeep[2]-surface[2])*mix,
	}
	return [3]float64{out[0] * mul, out[1] * mul, out[2] * mul}
}

// waterMottleT 水面色：底色混一点深档、明度微抖，逐面一份。
func waterMottleT(surface, surfaceDeep [3]float64, seed, bias float64) [3]float64 {
	return tileMottle(surface, surfaceDeep, seed, bias, 0.35, 0.99, 0.03)
}

// PushTurfSlab 草皮台：外沿六边形描边同一圈角点，台面两环斑驳，台沿斜面与侧壁是泥。
func PushTurfSlab(ctx *TileCtx, surface, surfaceDeep [3]float64) {
	from := len(ctx.Positions) / 3
	top := TERRAIN_TOP_Y
	edge := top * 0.5
	var mid, rim, bevel, foot [][3]float64
	for index := 0; index < 6; index++ {
		corner := HexCorners[index]
		mid = append(mid, [3]float64{corner[0] * 0.52, top, corner[1] * 0.52})
		rim = append(rim, [3]float64{corner[0] * 0.93, top, corner[1] * 0.93})
		bevel = append(bevel, [3]float64{corner[0], edge, corner[1]})
		foot = append(foot, [3]float64{corner[0], 0, corner[1]})
	}
	mottle := func(bias float64) [3]float64 {
		return tileMottle(surface, surfaceDeep, ctx.Seed, bias, 0.4, 0.98, 0.04)
	}
	center := [3]float64{0, top, 0}
	for index := 0; index < 6; index++ {
		next := (index + 1) % 6
		face := tileTint(ctx.Palette, mottle(float64(index)), 0.55)
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, center, mid[next], mid[index], face, 1, [3]float64{0, 1, 0})
		face2 := tileTint(ctx.Palette, mottle(float64(index+3)), 0.55)
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, mid[index], mid[next], rim[next], face2, 1, [3]float64{0, 1, 0})
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, mid[index], rim[next], rim[index], face2, 1, [3]float64{0, 1, 0})
		ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, rim[index], rim[next], bevel[next], bevel[index], tileTint(ctx.Palette, ctx.Palette.Soil, 0.35), 1, [3]float64{0, 0.5, 0})
		ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, bevel[index], bevel[next], foot[next], foot[index], ctx.Palette.SoilDark, 1, [3]float64{0, 0.2, 0})
	}
	pushStill(ctx, from, -1, 0)
}

// PushWaterSlab 水面台：台沿一圈湿泥坡围着一片沉下去的水面，水色两环斑驳、贴岸一环泛白当浪沫。
func PushWaterSlab(ctx *TileCtx, surface, surfaceDeep [3]float64, top float64) {
	from := len(ctx.Positions) / 3
	edge := top * 0.5
	waterY := WaterLevelOf(top)
	var mid, water, rim, bevel, foot [][3]float64
	for index := 0; index < 6; index++ {
		corner := HexCorners[index]
		mid = append(mid, [3]float64{corner[0] * 0.5, waterY, corner[1] * 0.5})
		water = append(water, [3]float64{corner[0] * 0.82, waterY, corner[1] * 0.82})
		rim = append(rim, [3]float64{corner[0] * 0.93, top, corner[1] * 0.93})
		bevel = append(bevel, [3]float64{corner[0], edge, corner[1]})
		foot = append(foot, [3]float64{corner[0], 0, corner[1]})
	}
	mottle := func(bias float64) [3]float64 { return waterMottleT(surface, surfaceDeep, ctx.Seed, bias) }
	// 贴岸浪沫：同一片水色往雪白提一小截，逐块抖开
	snow := hexLinear("#eef2f4")
	foam := [3]float64{
		surface[0] + (snow[0]-surface[0])*0.4,
		surface[1] + (snow[1]-surface[1])*0.4,
		surface[2] + (snow[2]-surface[2])*0.4,
	}
	wash := func(bias float64) [3]float64 {
		base := mottle(bias)
		k := 0.1 + wobble(bias+3, ctx.Seed)*0.16
		return [3]float64{
			base[0] + (foam[0]-base[0])*k,
			base[1] + (foam[1]-base[1])*k,
			base[2] + (foam[2]-base[2])*k,
		}
	}
	center := [3]float64{0, waterY, 0}
	for index := 0; index < 6; index++ {
		next := (index + 1) % 6
		face := tileTint(ctx.Palette, mottle(float64(index)), 0.55)
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, center, mid[next], mid[index], face, 1, [3]float64{0, 1, 0})
		face2 := tileTint(ctx.Palette, wash(float64(index+3)), 0.45)
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, mid[index], mid[next], water[next], face2, 1, [3]float64{0, 1, 0})
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, mid[index], water[next], water[index], face2, 1, [3]float64{0, 1, 0})
	}
	pushStill(ctx, from, -1, 1)
	shoreFrom := len(ctx.Positions) / 3
	for index := 0; index < 6; index++ {
		next := (index + 1) % 6
		ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, water[index], water[next], rim[next], rim[index], tileTint(ctx.Palette, ctx.Palette.SoilDark, 0.3), 1, [3]float64{0, 0.5, 0})
		ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, rim[index], rim[next], bevel[next], bevel[index], tileTint(ctx.Palette, ctx.Palette.Soil, 0.35), 1, [3]float64{0, 0.5, 0})
		ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, bevel[index], bevel[next], foot[next], foot[index], ctx.Palette.SoilDark, 1, [3]float64{0, 0.2, 0})
	}
	pushStill(ctx, shoreFrom, -1, 0)
}

// PushWaterTop 整格水面：铺满六边形的两环斑驳水面，顶点全打波光标记。
func PushWaterTop(ctx *TileCtx, surface, surfaceDeep [3]float64, top float64) {
	from := len(ctx.Positions) / 3
	waterY := WaterLevelOf(top)
	var mid, outer [][3]float64
	for index := 0; index < 6; index++ {
		corner := HexCorners[index]
		mid = append(mid, [3]float64{corner[0] * 0.5, waterY, corner[1] * 0.5})
		outer = append(outer, [3]float64{corner[0], waterY, corner[1]})
	}
	mottle := func(bias float64) [3]float64 { return waterMottleT(surface, surfaceDeep, ctx.Seed, bias) }
	center := [3]float64{0, waterY, 0}
	for index := 0; index < 6; index++ {
		next := (index + 1) % 6
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, center, mid[next], mid[index], tileTint(ctx.Palette, mottle(float64(index)), 0.55), 1, [3]float64{0, 1, 0})
		face := tileTint(ctx.Palette, mottle(float64(index+3)), 0.55)
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, mid[index], mid[next], outer[next], face, 1, [3]float64{0, 1, 0})
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, mid[index], outer[next], outer[index], face, 1, [3]float64{0, 1, 0})
	}
	pushStill(ctx, from, -1, 1)
}

// PushShoreBand 岸边土岸：只在贴岸的边向内长一条土带，内缘起伏、不走直线。
func PushShoreBand(ctx *TileCtx, shore []bool, top float64) {
	from := len(ctx.Positions) / 3
	waterY := WaterLevelOf(top)
	const SUB = 6
	const CORNER_W = 0.08
	topColor := tileTint(ctx.Palette, ctx.Palette.Soil, 0.35)
	slopeColor := tileTint(ctx.Palette, ctx.Palette.SoilDark, 0.3)
	for edge := 0; edge < 6; edge++ {
		if !shore[edge] {
			continue
		}
		a := HexCorners[edge]
		b := HexCorners[(edge+1)%6]
		swell := [2]float64{
			(wobble(float64(edge*7+1), ctx.Seed) - 0.5) * 0.05,
			(wobble(float64(edge*7+2), ctx.Seed) - 0.5) * 0.04,
		}
		var outer, inner [][3]float64
		for step := 0; step <= SUB; step++ {
			t := float64(step) / SUB
			x := a[0] + (b[0]-a[0])*t
			z := a[1] + (b[1]-a[1])*t
			width := CORNER_W
			if step != 0 && step != SUB {
				width += math.Sin(t*math.Pi)*swell[0] + math.Sin(t*math.Pi*2)*swell[1]
			}
			reach := math.Hypot(x, z)
			if reach == 0 {
				reach = 1
			}
			outer = append(outer, [3]float64{x, top, z})
			inner = append(inner, [3]float64{x / reach * (reach - width), top, z / reach * (reach - width)})
		}
		for step := 0; step < SUB; step++ {
			o0, o1 := outer[step], outer[step+1]
			i0, i1 := inner[step], inner[step+1]
			ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, o0, o1, i1, i0, topColor, 1, [3]float64{0, 0.5, 0})
			d0 := [3]float64{i0[0], waterY, i0[2]}
			d1 := [3]float64{i1[0], waterY, i1[2]}
			ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, i0, i1, d1, d0, slopeColor, 1, [3]float64{0, 0.5, 0})
		}
	}
	pushStill(ctx, from, -1, 0)
}

// Spots 一格里撒 count 个落点：确定性随机流，都落在台面内切圆里。
func Spots(seed float64, count int, radius, offset float64) [][3]float64 {
	var out [][3]float64
	for index := 0; index < count; index++ {
		angle := wobble(float64(index*3)+offset, seed) * TAU
		reach := math.Sqrt(wobble(float64(index*3)+offset+1, seed)) * radius
		out = append(out, [3]float64{
			math.Cos(angle) * reach,
			math.Sin(angle) * reach,
			wobble(float64(index*3)+offset+2, seed) * TAU,
		})
	}
	return out
}

// PushBlade 一根吃风的草叶（也当花茎用）：只记实例参数。
func PushBlade(ctx *TileCtx, x, z, yaw, height, width, bend float64, root, tip [3]float64, phase, amp, rate float64) {
	ctx.Blades = append(ctx.Blades, BladeInstance{
		X: x, Y: TERRAIN_TOP_Y, Z: z, Yaw: yaw, Width: width, Height: height,
		Lean: bend * height, Phase: phase, Amp: amp, Rate: rate,
		Root: tileTint(ctx.Palette, root, 0.25), Tip: tileTint(ctx.Palette, tip, 0.65),
	})
}

// PushTuft 一小丛草 / 干草：同处几根，朝向、高矮各自抖开。
func PushTuft(ctx *TileCtx, x, z float64, count int, height float64, root, tip [3]float64, amp float64) {
	for index := 0; index < count; index++ {
		angle := wobble(float64(index*3+1), ctx.Seed) * TAU
		reach := wobble(float64(index*3+2), ctx.Seed) * 0.05
		PushBlade(ctx,
			x+math.Cos(angle)*reach,
			z+math.Sin(angle)*reach,
			angle+wobble(float64(index*3+3), ctx.Seed)*1.4,
			height*(0.7+wobble(float64(index+41), ctx.Seed)*0.6),
			0.014,
			0.18+wobble(float64(index+57), ctx.Seed)*0.5,
			root, tip,
			wobble(float64(index+77), ctx.Seed)*TAU,
			amp,
			1.6+wobble(float64(index+91), ctx.Seed)*1.3,
		)
	}
}

// PushFlower 一朵小花：细茎顶着一圈花瓣与花心，整朵一起吃风。
func PushFlower(ctx *TileCtx, x, z, yaw, height float64, petal, core [3]float64, phase, amp, rate float64) {
	lean := 0.1 * height
	PushBlade(ctx, x, z, yaw, height, 0.008, 0.1, ctx.Palette.Stem, ctx.Palette.Stem, phase, amp, rate)
	ctx.Heads = append(ctx.Heads, HeadInstance{
		X:   x + math.Cos(yaw)*lean,
		Y:   TERRAIN_TOP_Y + height,
		Z:   z + math.Sin(yaw)*lean,
		Yaw: yaw, Size: 1, Phase: phase, Amp: amp, Rate: rate,
		Petal: tileTint(ctx.Palette, petal, 0.5), Core: tileTint(ctx.Palette, core, 0.5),
	})
}

// PushChip 一块碎石 / 土块：两圈收顶的小石块，顶面亮、侧面深。
func PushChip(ctx *TileCtx, x, z, radius, height float64, side, top [3]float64, y float64) {
	from := len(ctx.Positions) / 3
	// 每块按自己的位置换一股随机流：形状各不相同，同一位置永远同一块
	piece := ctx.Seed + math.Round((x+3)*613+(z+3)*389)
	var bottom, shoulder [][3]float64
	for index := 0; index < 6; index++ {
		angle := float64(index)/6*TAU + wobble(float64(index+17), piece)*0.9
		r := radius * (0.72 + wobble(float64(index+3), piece)*0.5)
		bottom = append(bottom, [3]float64{x + math.Cos(angle)*r, y, z + math.Sin(angle)*r})
		shoulder = append(shoulder, [3]float64{x + math.Cos(angle)*r*0.82, y + height*0.55, z + math.Sin(angle)*r*0.82})
	}
	apex := [3]float64{
		x + (wobble(41, piece)-0.5)*radius*0.5,
		y + height,
		z + (wobble(43, piece)-0.5)*radius*0.5,
	}
	sideColor := tileTint(ctx.Palette, side, 0.25)
	topColor := tileTint(ctx.Palette, top, 0.7)
	for index := 0; index < 6; index++ {
		next := (index + 1) % 6
		hint := [3]float64{(bottom[index][0] - x) / radius, 0.5, (bottom[index][2] - z) / radius}
		ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, bottom[index], bottom[next], shoulder[next], shoulder[index], sideColor, 1, hint)
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, shoulder[index], shoulder[next], apex, topColor, 1.06, [3]float64{0, 1, 0})
	}
	pushStill(ctx, from, -1, 0)
}

// PushPlate 一块石板：台面上凸起的不规则多边形石面，四周一圈断面。
func PushPlate(ctx *TileCtx, x, z, radius float64, sides int, yaw, lift float64, top, side [3]float64) {
	from := len(ctx.Positions) / 3
	piece := ctx.Seed + math.Round((x+3)*557+(z+3)*353)
	var ring [][3]float64
	for index := 0; index < sides; index++ {
		angle := yaw + float64(index)/float64(sides)*TAU
		r := radius * (0.78 + wobble(float64(index)+piece, piece)*0.44)
		ring = append(ring, [3]float64{
			x + math.Cos(angle)*r,
			TERRAIN_TOP_Y + lift + wobble(float64(index+21), piece)*0.002,
			z + math.Sin(angle)*r,
		})
	}
	crown := [3]float64{x, TERRAIN_TOP_Y + lift + 0.003, z}
	topColor := tileTint(ctx.Palette, top, 0.65)
	sideColor := tileTint(ctx.Palette, side, 0.2)
	for index := 0; index < sides; index++ {
		next := (index + 1) % sides
		ctx.Positions, ctx.Colors = tilePushTri(ctx.Positions, ctx.Colors, crown, ring[next], ring[index], topColor, 1+wobble(float64(index+5), piece)*0.12, [3]float64{0, 1, 0})
		foot := [3]float64{ring[index][0], TERRAIN_TOP_Y, ring[index][2]}
		footNext := [3]float64{ring[next][0], TERRAIN_TOP_Y, ring[next][2]}
		ctx.Positions, ctx.Colors = tilePushQuad(ctx.Positions, ctx.Colors, foot, footNext, ring[next], ring[index], sideColor, 1, [3]float64{0, 0.3, 0})
	}
	pushStill(ctx, from, -1, 0)
}

// PushPatch 一小片贴地圆斑：苔、深色草斑都走它。
func PushPatch(ctx *TileCtx, x, z, radius float64, color [3]float64) {
	from := len(ctx.Positions) / 3
	ctx.Positions, ctx.Colors = pushDisc(ctx.Positions, ctx.Colors, x, z, radius, 7, TERRAIN_TOP_Y+0.002, tileTint(ctx.Palette, color, 0.45), 1, ctx.Seed)
	pushStill(ctx, from, -1, 0)
}

// PushClod 一块土块：圆滚的土蛋（pushPebble），泥地踩出来的那种。
func PushClod(ctx *TileCtx, x, z, radius, height float64, color [3]float64) {
	from := len(ctx.Positions) / 3
	ctx.Positions, ctx.Colors = pushPebble(ctx.Positions, ctx.Colors, x, z, radius, height, tileTint(ctx.Palette, color, 0.35), TERRAIN_TOP_Y)
	pushStill(ctx, from, -1, 0)
}

// PushMushroom 一朵蘑菇：细柄顶一顶小伞。
func PushMushroom(ctx *TileCtx, x, z, scale float64) {
	from := len(ctx.Positions) / 3
	height := 0.07 * scale
	ctx.Positions, ctx.Colors = pushBeam(ctx.Positions, ctx.Colors,
		[3]float64{x, TERRAIN_TOP_Y, z}, [3]float64{x, TERRAIN_TOP_Y + height, z},
		0.013*scale, tileTint(ctx.Palette, ctx.Palette.Stem, 0.3), 5)
	pushStill(ctx, from, -1, 0)
	PushChip(ctx, x, z, 0.055*scale, 0.03*scale,
		[3]float64{ctx.Palette.Cap[0] * 0.82, ctx.Palette.Cap[1] * 0.82, ctx.Palette.Cap[2] * 0.82},
		ctx.Palette.Cap, TERRAIN_TOP_Y+height*0.86)
}

// PushChipScatter 碎石散粒：大小、深浅两色轮着来。
func PushChipScatter(ctx *TileCtx, count int, radius, height, offset, y float64) {
	for index, spot := range Spots(ctx.Seed, count, 0.68, offset) {
		dark := index%2 == 1
		side, top := ctx.Palette.Stone, ctx.Palette.StoneDark
		if dark {
			side, top = ctx.Palette.StoneDark, ctx.Palette.Stone
		}
		PushChip(ctx, spot[0], spot[1],
			radius*(0.55+wobble(float64(index+111), ctx.Seed)*0.9),
			height*(0.5+wobble(float64(index+211), ctx.Seed)*1),
			side, top, y)
	}
}

// PushLakeStones 浅水的石头碎石：两块石头冒头、几颗碎石落浅。
func PushLakeStones(ctx *TileCtx, top float64) {
	y := WaterLevelOf(top)
	for index, spot := range Spots(ctx.Seed, 2, 0.52, 20) {
		PushChip(ctx, spot[0], spot[1],
			0.08+wobble(float64(index+241), ctx.Seed)*0.05,
			0.05+wobble(float64(index+251), ctx.Seed)*0.03,
			ctx.Palette.StoneDark, ctx.Palette.Stone, y)
	}
	PushChipScatter(ctx, 4, 0.045, 0.026, 60, y)
}

// PushGravelDetail 碎石地的碎石面：两三滩碎石滩——滩心石大、滩边渐小渐稀。
func PushGravelDetail(ctx *TileCtx) {
	seed := ctx.Seed
	base := wobble(305, seed) * TAU
	patches := 2 + int(math.Round(wobble(11, seed)*1.2))
	for patch := 0; patch < patches; patch++ {
		angle := base + (wobble(float64(patch*7+301), seed)-0.5)*1.3
		reach := 0.18 + wobble(float64(patch*7+302), seed)*0.28
		px, pz := math.Cos(angle)*reach, math.Sin(angle)*reach
		spread := 0.12 + wobble(float64(patch*7+303), seed)*0.1
		count := 7 + int(math.Round(wobble(float64(patch*7+304), seed)*5))
		for index, chip := range Spots(seed, count, spread, float64(320+patch*60)) {
			tide := math.Min(math.Hypot(chip[0], chip[1])/spread, 1)
			size := (0.085 - tide*0.05) * (0.65 + wobble(float64(index+331), seed)*0.7)
			dark := (index+patch)%2 == 1
			side, top := ctx.Palette.Stone, ctx.Palette.StoneDark
			if dark {
				side, top = ctx.Palette.StoneDark, ctx.Palette.Stone
			}
			PushChip(ctx, px+chip[0], pz+chip[1], size, size*0.42, side, top, TERRAIN_TOP_Y)
		}
	}
	for index, spot := range Spots(seed, 4, 0.62, 380) {
		PushChip(ctx, spot[0], spot[1],
			0.022+wobble(float64(index+341), seed)*0.018, 0.012,
			ctx.Palette.StoneDark, ctx.Palette.Stone, TERRAIN_TOP_Y)
	}
}

// PushRockyDetail 石板地的石面：两三摊石板滩——滩心大板当锚、滩边小板渐散，缝里苔与碎石。
func PushRockyDetail(ctx *TileCtx) {
	seed := ctx.Seed
	patches := 2 + int(math.Round(wobble(21, seed)*1.2))
	for patch := 0; patch < patches; patch++ {
		angle := wobble(float64(patch*7+401), seed) * TAU
		reach := 0.12 + wobble(float64(patch*7+402), seed)*0.26
		px, pz := math.Cos(angle)*reach, math.Sin(angle)*reach
		spread := 0.14 + wobble(float64(patch*7+403), seed)*0.1
		count := 3 + int(math.Round(wobble(float64(patch*7+404), seed)*2))
		for index, plate := range Spots(seed, count, spread, float64(420+patch*60)) {
			tide := math.Min(math.Hypot(plate[0], plate[1])/spread, 1)
			size := (0.3 - tide*0.16) * (0.7 + wobble(float64(index+431), seed)*0.6)
			PushPlate(ctx, px+plate[0], pz+plate[1], size, 6+(index%3), plate[2],
				0.006+wobble(float64(index+441), seed)*0.012,
				ctx.Palette.Stone, ctx.Palette.StoneDark)
		}
	}
	for index, spot := range Spots(seed, 4, 0.62, 460) {
		PushPatch(ctx, spot[0], spot[1], 0.07+wobble(float64(index+451), seed)*0.07, ctx.Palette.Moss)
	}
	PushChipScatter(ctx, 6, 0.04, 0.028, 80, TERRAIN_TOP_Y)
}

// pushDisc 贴地小圆斑（kit/primitives pushDisc 1:1）：sides 边形盘，半径微抖。
func pushDisc(positions, colors []float32, cx, cz, radius float64, sides int, y float64, base [3]float64, bias, seed float64) ([]float32, []float32) {
	center := [3]float64{cx, y, cz}
	at := func(index int) [3]float64 {
		angle := float64(index) / float64(sides) * TAU
		r := radius * (1 + wobble(float64(index%sides), seed)*0.03)
		return [3]float64{cx + math.Cos(angle)*r, y, cz + math.Sin(angle)*r}
	}
	for index := 0; index < sides; index++ {
		positions, colors = tilePushTri(positions, colors, center, at(index+1), at(index), base, bias, [3]float64{0, 1, 0})
	}
	return positions, colors
}

// pushBeam 两点之间的细圆柱（kit/primitives pushBeam 1:1，无端面）。
func pushBeam(positions, colors []float32, from, to [3]float64, radius float64, base [3]float64, sides int) ([]float32, []float32) {
	ax, ay, az := to[0]-from[0], to[1]-from[1], to[2]-from[2]
	length := math.Hypot(ax, math.Hypot(ay, az))
	if length == 0 {
		length = 1
	}
	axis := [3]float64{ax / length, ay / length, az / length}
	ref := [3]float64{0, 1, 0}
	if math.Abs(axis[1]) > 0.9 {
		ref = [3]float64{1, 0, 0}
	}
	// n1 = normalize(cross(ref, axis))、n2 = cross(axis, n1)
	n1 := [3]float64{ref[1]*axis[2] - ref[2]*axis[1], ref[2]*axis[0] - ref[0]*axis[2], ref[0]*axis[1] - ref[1]*axis[0]}
	n1Len := math.Hypot(n1[0], math.Hypot(n1[1], n1[2]))
	if n1Len == 0 {
		n1Len = 1
	}
	n1 = [3]float64{n1[0] / n1Len, n1[1] / n1Len, n1[2] / n1Len}
	n2 := [3]float64{axis[1]*n1[2] - axis[2]*n1[1], axis[2]*n1[0] - axis[0]*n1[2], axis[0]*n1[1] - axis[1]*n1[0]}
	ring := func(base3 [3]float64, index int) [3]float64 {
		angle := float64(index) / float64(sides) * TAU
		cos, sin := math.Cos(angle)*radius, math.Sin(angle)*radius
		return [3]float64{
			base3[0] + n1[0]*cos + n2[0]*sin,
			base3[1] + n1[1]*cos + n2[1]*sin,
			base3[2] + n1[2]*cos + n2[2]*sin,
		}
	}
	for index := 0; index < sides; index++ {
		angle := (float64(index) + 0.5) / float64(sides) * TAU
		hint := [3]float64{
			n1[0]*math.Cos(angle) + n2[0]*math.Sin(angle),
			n1[1]*math.Cos(angle) + n2[1]*math.Sin(angle),
			n1[2]*math.Cos(angle) + n2[2]*math.Sin(angle),
		}
		positions, colors = tilePushQuad(positions, colors,
			ring(from, index), ring(from, index+1), ring(to, index+1), ring(to, index),
			base, 1, hint)
	}
	return positions, colors
}
