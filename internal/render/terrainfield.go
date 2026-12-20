package render

// terrainfield.go（P9.3）：地形素材场（TS models/terrain/terrainField.ts 1:1）——
// 每格一层平铺地表 + lite 草叶 / 小花，替代平色填色的「地板感」。水格铺整格水面 + 沿岸土岸，
// 石地走样张整体配方（pushGravelDetail/pushRockyDetail）。按行带分批（BAND_ROWS 格一带），
// 带是包围球的单位；换季 / 积雪只重算颜色（recolor），位置与实例矩阵一次建好不动。

import (
	"math"
	"sort"

	"tiny-town-go/internal/sim"
)

// FIELD_TOP_Y 地表高度：压过填色、落在泥痕（0.004）之下，草叶从它往上长。
const FIELD_TOP_Y = 0.002

// bandRows 一带多少行格：包围球按带算，镜头剔除整带。
const bandRows = 8

// BandRowOf 这一格归哪一带：重建找带时按它对号。
func BandRowOf(row int) int { return row / bandRows }

// bladeRole 草叶 / 花茎的角色：绿草、干草、花茎各吃哪两档色。
const (
	bladeRoleGreen = 0
	bladeRoleStraw = 1
	bladeRoleStem  = 2
)

// fieldScatter 一格的地形素材摆法（lite）：绿草 / 干草 / 花各多少。
type fieldScatter struct {
	green, straw, flowers int
	height                float64
}

// fieldScatters 每种地形的 lite 摆法（TS FIELD_SCATTER）。
var fieldScatters = map[string]fieldScatter{
	"grass":    {green: 47, straw: 0, flowers: 5, height: 0.17},
	"meadow":   {green: 30, straw: 0, flowers: 8, height: 0.13},
	"forest":   {green: 22, straw: 10, flowers: 0, height: 0.1},
	"rocky":    {green: 10, straw: 4, flowers: 0, height: 0.08},
	"gravel":   {green: 0, straw: 9, flowers: 0, height: 0.07},
	"flat":     {green: 12, straw: 6, flowers: 0, height: 0.09},
	"lake":     {green: 0, straw: 0, flowers: 0, height: 0},
	"deeplake": {green: 0, straw: 0, flowers: 0, height: 0},
}

// tileSeed 一格的摆位随机流：同一格永远同一片草。
func tileSeed(seed uint32, col, row int) float64 {
	return math.Floor(sim.Hash2(uint32(col), uint32(row), seed) * 0x7fffffff)
}

// lakeDecorSalt 浅水的点缀开不开张的盐。
const lakeDecorSalt = 0x9f3a7c15

// lakeDecorOf 浅水点缀（石头水草）按格哈希三成开张。
func lakeDecorOf(col, row int, seed uint32) bool {
	return sim.Hash2(uint32(col), uint32(row), seed^lakeDecorSalt) < 0.3
}

// scatter 撒点：格内确定性随机，index 分股。
func scatterField(seed float64, count int, offset, radius float64) [][3]float64 {
	var out [][3]float64
	for index := 0; index < count; index++ {
		angle := wobble(float64(index*3)+offset, seed) * math.Pi * 2
		reach := math.Sqrt(wobble(float64(index*3)+offset+1, seed)) * radius
		out = append(out, [3]float64{
			math.Cos(angle) * reach,
			math.Sin(angle) * reach,
			wobble(float64(index*3)+offset+2, seed) * math.Pi * 2,
		})
	}
	return out
}

// TerrainFieldBand 一带的几何与实例。
type TerrainFieldBand struct {
	Positions   []float32
	Colors      []float32 // 当前色（recolor 写）
	ColorsNext  []float32 // 换之后
	SwayFlex    []float32 // 逐顶点（静止 0——场里只有地表静态件烘顶点）
	SwayPhase   []float32
	SwayAmp     []float32
	SwayRate    []float32
	WaterMix    []float32
	Blades      TerrainInstances
	Heads       TerrainInstances
	BladeBase   int
	FlowerCount int
	CenterX     float64
	CenterZ     float64
	Radius      float64 // 包围球（含草高余量 1.6）
}

// bladeRecipe 建场时记下的摆位配方：重算颜色时按它写回。
type bladeRecipe struct {
	role   int
	jitter float64
}

type headRecipe struct {
	petal  int
	jitter float64
}

// detailRecipe 石面细节的一段：样张整体配方在几何里的哪一段，换季按同一份配方重画颜色。
type detailRecipe struct {
	from    int
	terrain string
	seed    float64
	col     int
	row     int
	shore   []bool
	decor   bool
}

// fieldTileEntry 这一带的地表：tileIndex 指它，地表色按它取。
type fieldTileEntry struct {
	col, row int
	terrain  string
}

// bandRecipes 一带的重算配方。
type bandRecipes struct {
	mottle    []float32
	jitter    []float32
	tileIndex []int
	tiles     []fieldTileEntry
	blades    []bladeRecipe
	heads     []headRecipe
	details   []detailRecipe
}

// fieldTint 雪盖混色：往雪色按 weight × snow 插值（TS tintRgb，PALETTE.snow=#e8eef2 线性）。
func fieldTint(out []float32, r, g, b, snow, weight float64) []float32 {
	t := snow * weight
	sn := hexLinear("#e8eef2")
	return append(out,
		float32(r+(sn[0]-r)*t),
		float32(g+(sn[1]-g)*t),
		float32(b+(sn[2]-b)*t),
	)
}

// fieldPushSurface 一格的地表扇面：中心 + 六角，逐顶点记斑驳与抖动（TS pushSurface）。
func fieldPushSurface(positions []float32, mottle, jitter *[]float32, tileIndex *[]int, water *[]float32, centerX, centerZ float64, seed float64, tileSlot int) []float32 {
	var corners [6][3]float64
	for corner := 0; corner < 6; corner++ {
		point := HexCorners[corner]
		corners[corner] = [3]float64{centerX + point[0], FIELD_TOP_Y, centerZ + point[1]}
	}
	middle := [3]float64{centerX, FIELD_TOP_Y, centerZ}
	push := func(vertex [3]float64, index int) {
		positions = append(positions, float32(vertex[0]), float32(vertex[1]), float32(vertex[2]))
		*mottle = append(*mottle, float32(wobble(float64(index+11), seed)))
		*jitter = append(*jitter, float32(0.97+wobble(float64(index+29), seed)*0.06))
		*tileIndex = append(*tileIndex, tileSlot)
		*water = append(*water, 0)
	}
	for corner := 0; corner < 6; corner++ {
		next := (corner + 1) % 6
		push(middle, corner)
		push(corners[corner], corner+3)
		push(corners[next], corner+6)
	}
	return positions
}

// fieldBladeRecord 一根草叶（也当花茎）的实例参数。
func fieldBladeRecord(atX, atZ float64, spot [3]float64, height, widthRoll float64, role int, seed float64, index int) BladeInstance {
	bend := 0.2 + wobble(float64(index+601), seed)*0.35
	width := 0.014
	amp := 0.02
	if role == bladeRoleStraw {
		width = 0.012
		amp = 0.012
	}
	return BladeInstance{
		X: atX + spot[0], Y: FIELD_TOP_Y, Z: atZ + spot[1],
		Yaw:    spot[2],
		Width:  width + widthRoll*0.008,
		Height: height,
		Lean:   bend * height,
		Phase:  spot[2],
		Amp:    amp * (0.7 + wobble(float64(index+701), seed)*0.6),
		Rate:   1.6 + wobble(float64(index+801), seed)*1.3,
		Root:   [3]float64{1, 1, 1}, // DUMMY 占位：recolor 重写
		Tip:    [3]float64{1, 1, 1},
	}
}

// pushFieldReeds 浅水的水草：两小丛立在水里。
func pushFieldReeds(atX, atZ float64, seed float64, records *[]BladeInstance, recipes *[]bladeRecipe) {
	for t, center := range scatterField(seed, 2, 20, 0.5) {
		height := 0.15
		count := 5
		if t != 0 {
			height = 0.12
			count = 4
		}
		for blade := 0; blade < count; blade++ {
			index := t*5 + blade
			angle := wobble(float64(index+311), seed) * TAU
			reach := wobble(float64(index+312), seed) * 0.05
			spot := [3]float64{center[0] + math.Cos(angle)*reach, center[1] + math.Sin(angle)*reach, angle}
			h := height * (0.7 + wobble(float64(index+321), seed)*0.6)
			*records = append(*records, fieldBladeRecord(atX, atZ, spot, h, wobble(float64(index+411), seed), bladeRoleGreen, seed, index))
			*recipes = append(*recipes, bladeRecipe{role: bladeRoleGreen, jitter: 0.94 + wobble(float64(index+511), seed)*0.12})
		}
	}
}

// fieldShoreFlagsOf 一格六条边贴不贴岸：邻格不是水（含图外）就算岸。
func fieldShoreFlagsOf(col, row int, terrainOf func(col, row int) string) []bool {
	at := sim.TileCenter(col, row)
	var flags []bool
	for edge := 0; edge < 6; edge++ {
		a := HexCorners[edge]
		b := HexCorners[(edge+1)%6]
		nx := at.X + (a[0]+b[0])/2*1.1
		nz := at.Z + (a[1]+b[1])/2*1.1
		neighbor := sim.TileAt(nx, nz)
		flags = append(flags, !sim.IsWaterTerrain(sim.Terrain(terrainOf(neighbor.Col, neighbor.Row))))
	}
	return flags
}

// fieldPushWaterRecipe 一格水面的整体配方：整格水面 + 沿岸土岸 + 开张的浅水石头。
func fieldPushWaterRecipe(ctx *TileCtx, shore []bool, pair [2][3]float64, decor bool) {
	PushWaterTop(ctx, pair[0], pair[1], FIELD_TOP_Y)
	PushShoreBand(ctx, shore, FIELD_TOP_Y)
	if decor {
		PushLakeStones(ctx, FIELD_TOP_Y)
	}
}

// BuiltBand 一带：位置、实例与重算颜色的配方。
type builtFieldBand struct {
	band    TerrainFieldBand
	recipes bandRecipes
}

// buildFieldBand 一带的几何与实例（TS buildBand）。
func buildFieldBand(cells []sim.TileCoord, terrainOf func(col, row int) string, seed uint32, blocked func() map[string]bool, density float64, palette TerrainTileColors) builtFieldBand {
	var positions, mottle, jitter []float32
	var tileIndex []int
	var water []float32
	var surfaceTiles []fieldTileEntry
	tileSlot := map[string]int{}
	var bladeRecords []BladeInstance
	var headRecords []HeadInstance
	var bladeRecipes []bladeRecipe
	var headRcp []headRecipe
	var details []detailRecipe
	type flowerItem struct {
		rank       float64
		stem       BladeInstance
		stemRecipe bladeRecipe
		head       HeadInstance
		headRecipe headRecipe
	}
	var flowerQueue []flowerItem
	for _, cell := range cells {
		terrain := terrainOf(cell.Col, cell.Row)
		if terrain == "" {
			continue
		}
		at := sim.TileCenter(cell.Col, cell.Row)
		seedF := tileSeed(seed, cell.Col, cell.Row)
		if sim.IsWaterTerrain(sim.Terrain(terrain)) {
			if terrain == "lake" && lakeDecorOf(cell.Col, cell.Row, uint32(seedF)) {
				pushFieldReeds(at.X, at.Z, seedF, &bladeRecords, &bladeRecipes)
			}
			continue
		}
		key := sim.TileKey(cell)
		slot, ok := tileSlot[key]
		if !ok {
			slot = len(surfaceTiles)
			tileSlot[key] = slot
			surfaceTiles = append(surfaceTiles, fieldTileEntry{cell.Col, cell.Row, terrain})
		}
		positions = fieldPushSurface(positions, &mottle, &jitter, &tileIndex, &water, at.X, at.Z, seedF, slot)
		if blocked()[key] {
			continue
		}
		recipe := fieldScatters[terrain]
		height := recipe.height
		for index, spot := range scatterField(seedF, int(math.Round(float64(recipe.green)*density)), 0, 0.72) {
			h := height * (0.65 + wobble(float64(index+301), seedF)*0.7)
			bladeRecords = append(bladeRecords, fieldBladeRecord(at.X, at.Z, spot, h, wobble(float64(index+401), seedF), bladeRoleGreen, seedF, index))
			bladeRecipes = append(bladeRecipes, bladeRecipe{role: bladeRoleGreen, jitter: 0.94 + wobble(float64(index+501), seedF)*0.12})
		}
		tufts := int(math.Max(1, math.Round(float64(recipe.straw)*density/3)))
		for t, center := range scatterField(seedF, tufts, 60, 0.5) {
			for blade := 0; blade < 3; blade++ {
				index := t*3 + blade
				angle := wobble(float64(index+311), seedF) * TAU
				reach := wobble(float64(index+312), seedF) * 0.05
				spot := [3]float64{center[0] + math.Cos(angle)*reach, center[1] + math.Sin(angle)*reach, angle}
				h := height * 0.6 * (0.7 + wobble(float64(index+321), seedF)*0.6)
				bladeRecords = append(bladeRecords, fieldBladeRecord(at.X, at.Z, spot, h, wobble(float64(index+411), seedF), bladeRoleStraw, seedF, index+70))
				bladeRecipes = append(bladeRecipes, bladeRecipe{role: bladeRoleStraw, jitter: 0.94 + wobble(float64(index+511), seedF)*0.12})
			}
		}
		for index, spot := range scatterField(seedF, int(math.Round(float64(recipe.flowers)*density)), 120, 0.66) {
			h := height * 1.1 * (0.75 + wobble(float64(index+321), seedF)*0.5)
			wind := struct{ phase, amp, rate float64 }{
				wobble(float64(index+901), seedF) * math.Pi * 2,
				0.012 + wobble(float64(index+911), seedF)*0.008,
				1.7 + wobble(float64(index+921), seedF)*1.1,
			}
			flowerQueue = append(flowerQueue, flowerItem{
				rank: wobble(float64(index*17+53), seedF),
				stem: BladeInstance{
					X: at.X + spot[0], Y: FIELD_TOP_Y, Z: at.Z + spot[1],
					Yaw: spot[2], Width: 0.008, Height: h, Lean: 0.1 * h,
					Phase: wind.phase, Amp: wind.amp, Rate: wind.rate,
					Root: [3]float64{1, 1, 1}, Tip: [3]float64{1, 1, 1},
				},
				stemRecipe: bladeRecipe{role: bladeRoleStem, jitter: 0.96 + wobble(float64(index+521), seedF)*0.08},
				head: HeadInstance{
					X:   at.X + spot[0] + math.Cos(spot[2])*0.1*h,
					Y:   FIELD_TOP_Y + h,
					Z:   at.Z + spot[1] + math.Sin(spot[2])*0.1*h,
					Yaw: spot[2], Size: 1, Phase: wind.phase, Amp: wind.amp, Rate: wind.rate,
					Petal: [3]float64{1, 1, 1}, Core: [3]float64{1, 1, 1},
				},
				headRecipe: headRecipe{petal: index % 4, jitter: 0.96 + wobble(float64(index+531), seedF)*0.08},
			})
		}
	}
	bladeBase := len(bladeRecords)
	sort.SliceStable(flowerQueue, func(i, j int) bool { return flowerQueue[i].rank < flowerQueue[j].rank })
	for _, flower := range flowerQueue {
		bladeRecords = append(bladeRecords, flower.stem)
		bladeRecipes = append(bladeRecipes, flower.stemRecipe)
		headRecords = append(headRecords, flower.head)
		headRcp = append(headRcp, flower.headRecipe)
	}
	// 石地的碎石 / 石板面与水面：样张的整体配方直接铺
	for _, cell := range cells {
		terrain := terrainOf(cell.Col, cell.Row)
		if terrain == "" {
			continue
		}
		if terrain != "gravel" && terrain != "rocky" && !sim.IsWaterTerrain(sim.Terrain(terrain)) {
			continue
		}
		if blocked()[sim.TileKey(cell)] {
			continue
		}
		seedF := tileSeed(seed, cell.Col, cell.Row)
		ctx := &TileCtx{Palette: palette, Surface: [2][3]float64{{1, 1, 1}, {1, 1, 1}}, Seed: seedF}
		from := len(positions) / 3
		var shore []bool
		if sim.IsWaterTerrain(sim.Terrain(terrain)) {
			shore = fieldShoreFlagsOf(cell.Col, cell.Row, terrainOf)
		}
		decor := terrain == "lake" && lakeDecorOf(cell.Col, cell.Row, uint32(seedF))
		if terrain == "gravel" {
			PushGravelDetail(ctx)
		} else if terrain == "rocky" {
			PushRockyDetail(ctx)
		} else {
			fieldPushWaterRecipe(ctx, shore, [2][3]float64{{1, 1, 1}, {1, 1, 1}}, decor)
		}
		// 配方以格心为原点画，这里按格心平移进世界坐标（ctx.Positions 是局部段，全段平移）
		at := sim.TileCenter(cell.Col, cell.Row)
		for vertex := 0; vertex < len(ctx.Positions)/3; vertex++ {
			ctx.Positions[vertex*3] += float32(at.X)
			ctx.Positions[vertex*3+2] += float32(at.Z)
		}
		positions = append(positions, ctx.Positions...)
		details = append(details, detailRecipe{from: from, terrain: terrain, seed: seedF, col: cell.Col, row: cell.Row, shore: shore, decor: decor})
		water = append(water, ctx.WaterMix...)
	}
	blades := PackBlades(bladeRecords)
	heads := PackHeads(headRecords)
	count := len(positions) / 3
	// 包围球：一带的格心铺开 + 草高余量
	cx, cz := 0.0, 0.0
	for _, cell := range cells {
		at := sim.TileCenter(cell.Col, cell.Row)
		cx += at.X
		cz += at.Z
	}
	cx /= float64(len(cells))
	cz /= float64(len(cells))
	radius := 0.0
	for _, cell := range cells {
		at := sim.TileCenter(cell.Col, cell.Row)
		radius = math.Max(radius, math.Hypot(at.X-cx, at.Z-cz))
	}
	radius += 1.6
	band := TerrainFieldBand{
		Positions:   positions,
		Colors:      make([]float32, count*3),
		ColorsNext:  make([]float32, count*3),
		SwayFlex:    make([]float32, count),
		SwayPhase:   make([]float32, count),
		SwayAmp:     make([]float32, count),
		SwayRate:    make([]float32, count),
		WaterMix:    water,
		Blades:      blades,
		Heads:       heads,
		BladeBase:   bladeBase,
		FlowerCount: len(flowerQueue),
		CenterX:     cx,
		CenterZ:     cz,
		Radius:      radius,
	}
	return builtFieldBand{
		band: band,
		recipes: bandRecipes{
			mottle: mottle, jitter: jitter, tileIndex: tileIndex,
			tiles: surfaceTiles, blades: bladeRecipes, heads: headRcp, details: details,
		},
	}
}

// TerrainSurfaceOf 地表主体色：给格子与地形，回老纯色地板的配色（线性 rgb）。
type TerrainSurfaceOf func(col, row int, terrain string) [3]float64

// TerrainField 一格地形素材场：分带几何 + 一份廉价重算颜色的入口。
type TerrainField struct {
	Bands      []TerrainFieldBand
	BandSlot   map[int]int // 行带号 → bands 下标
	BandCells  [][]sim.TileCoord
	allRecipes []bandRecipes
	terrainOf  func(col, row int) string
	seed       uint32
	blocked    func() map[string]bool
	density    float64
	palette    TerrainTileColors
}

// BandIndexOf 这一格归哪一带。
func (f *TerrainField) BandIndexOf(col, row int) int {
	if slot, ok := f.BandSlot[BandRowOf(row)]; ok {
		return slot
	}
	return -1
}

// buildTerrainField 建场（TS buildTerrainField）：按行带分批。
func BuildTerrainField(cells []sim.TileCoord, terrainOf func(col, row int) string, seed uint32, blocked func() map[string]bool, density float64, palette TerrainTileColors) *TerrainField {
	byBand := map[int][]sim.TileCoord{}
	for _, cell := range cells {
		band := BandRowOf(cell.Row)
		byBand[band] = append(byBand[band], cell)
	}
	bands := []int{}
	for band := range byBand {
		bands = append(bands, band)
	}
	sort.Ints(bands)
	field := &TerrainField{
		BandSlot:  map[int]int{},
		terrainOf: terrainOf,
		seed:      seed,
		blocked:   blocked,
		density:   density,
		palette:   palette,
	}
	for _, band := range bands {
		list := byBand[band]
		built := buildFieldBand(list, terrainOf, seed, blocked, density, palette)
		field.BandSlot[band] = len(field.Bands)
		field.BandCells = append(field.BandCells, list)
		field.Bands = append(field.Bands, built.band)
		field.allRecipes = append(field.allRecipes, built.recipes)
	}
	return field
}

// Recolor 重算颜色：which 选写「当前」还是「换之后」那份（TS recolor）。
func (f *TerrainField) Recolor(which string, palette TerrainTileColors, snow float64, surfaceOf TerrainSurfaceOf) {
	for bandIndex := range f.Bands {
		band := &f.Bands[bandIndex]
		recipe := &f.allRecipes[bandIndex]
		writeFieldSurface(band, which, recipe, palette, snow, surfaceOf)
		bladeColors := band.Blades.ColorsNow
		if which != "now" {
			bladeColors = band.Blades.ColorsNext
		}
		writeFieldInstanceColors(bladeColors, band.Blades.Count, func(index int) (a, b [3]float64) {
			blade := recipe.blades[index]
			root, tip := bladePairOf(blade.role, palette)
			jitter := blade.jitter
			a = tintFieldRgb(root[0]*jitter, root[1]*jitter, root[2]*jitter, snow, 0.25)
			b = tintFieldRgb(tip[0]*jitter, tip[1]*jitter, tip[2]*jitter, snow, 0.65)
			return
		})
		headColors := band.Heads.ColorsNow
		if which != "now" {
			headColors = band.Heads.ColorsNext
		}
		writeFieldInstanceColors(headColors, band.Heads.Count, func(index int) (a, b [3]float64) {
			head := recipe.heads[index]
			petal := palette.Petals[head.petal%len(palette.Petals)]
			jitter := head.jitter
			a = tintFieldRgb(petal[0]*jitter, petal[1]*jitter, petal[2]*jitter, snow, 0.5)
			b = tintFieldRgb(palette.FlowerCore[0], palette.FlowerCore[1], palette.FlowerCore[2], snow, 0.5)
			return
		})
	}
}

// RebuildBand 重建一带（挡草的格变了）：返回新的一带。
func (f *TerrainField) RebuildBand(index int) *TerrainFieldBand {
	cells := f.BandCells[index]
	if cells == nil {
		cells = []sim.TileCoord{}
	}
	built := buildFieldBand(cells, f.terrainOf, f.seed, f.blocked, f.density, f.palette)
	f.Bands[index] = built.band
	f.allRecipes[index] = built.recipes
	return &f.Bands[index]
}

// bladePairOf 草叶 / 花茎的角色色。
func bladePairOf(role int, palette TerrainTileColors) (root, tip [3]float64) {
	switch role {
	case bladeRoleStraw:
		return palette.Straw, palette.Straw
	case bladeRoleStem:
		return palette.Stem, palette.Stem
	}
	return palette.Blade, palette.BladeTip
}

// tintFieldRgb 雪盖混色（就地算三元组）。
func tintFieldRgb(r, g, b, snow, weight float64) [3]float64 {
	t := snow * weight
	sn := hexLinear("#e8eef2")
	return [3]float64{r + (sn[0]-r)*t, g + (sn[1]-g)*t, b + (sn[2]-b)*t}
}

// writeFieldSurface 写地表色：主体色 × 斑驳 × 明度抖动 × 雪盖（TS writeSurface）。
func writeFieldSurface(band *TerrainFieldBand, which string, recipe *bandRecipes, palette TerrainTileColors, snow float64, surfaceOf TerrainSurfaceOf) {
	out := band.Colors
	if which != "now" {
		out = band.ColorsNext
	}
	for vertex := 0; vertex < len(recipe.mottle); vertex++ {
		tile := recipe.tiles[recipe.tileIndex[vertex]]
		rgb := surfaceOf(tile.col, tile.row, tile.terrain)
		shade := (1 - float64(recipe.mottle[vertex])*0.07) * float64(recipe.jitter[vertex])
		tinted := tintFieldRgb(rgb[0]*shade, rgb[1]*shade, rgb[2]*shade, snow, 0.55)
		out[vertex*3] = float32(tinted[0])
		out[vertex*3+1] = float32(tinted[1])
		out[vertex*3+2] = float32(tinted[2])
	}
	// 石面细节与水面：按同一份样张配方重画颜色
	for _, detail := range recipe.details {
		detailPalette := palette
		detailPalette.Snow = snow
		ctx := &TileCtx{Palette: detailPalette, Surface: [2][3]float64{{1, 1, 1}, {1, 1, 1}}, Seed: detail.seed}
		if detail.terrain == "gravel" {
			PushGravelDetail(ctx)
		} else if detail.terrain == "rocky" {
			PushRockyDetail(ctx)
		} else {
			rgb := surfaceOf(detail.col, detail.row, detail.terrain)
			pair := [2][3]float64{rgb, {rgb[0] * 0.93, rgb[1] * 0.93, rgb[2] * 0.93}}
			fieldPushWaterRecipe(ctx, detail.shore, pair, detail.decor)
		}
		copy(out[detail.from*3:], toFloat32(toFloat64(ctx.Colors)))
	}
}

// writeFieldInstanceColors 写实例色：A/B 交错（根 / 尖 或 花瓣 / 花心）。
func writeFieldInstanceColors(out []float32, count int, at func(index int) (a, b [3]float64)) {
	for index := 0; index < count; index++ {
		a, b := at(index)
		out[index*6] = float32(a[0])
		out[index*6+1] = float32(a[1])
		out[index*6+2] = float32(a[2])
		out[index*6+3] = float32(b[0])
		out[index*6+4] = float32(b[1])
		out[index*6+5] = float32(b[2])
	}
}
