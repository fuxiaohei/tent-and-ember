package render

// tilemodel.go（P9.3）：地形素材几何（TS models/terrain/tileModel.ts 1:1）——
// 一格带细节的地表：草皮台（tileParts）+ 按样张 id 的摆法（compose* 八配方），
// 吃风件柔度逐顶点烘进几何、颜色按当季色板烘进顶点色。换季只重算颜色（CollectTerrainTileColors），
// 位置与顶点数不变。

import (
	"math"
	"sort"
)

// TerrainTileBatch 一批地形素材几何：静态件 + 草叶花头实例。
type TerrainTileBatch struct {
	Positions   []float32 // 3 × 顶点
	Colors      []float32 // 3 × 顶点（当前色）
	ColorsNext  []float32 // 3 × 顶点（换之后，初始同当前）
	SwayFlex    []float32 // 1 × 顶点
	SwayPhase   []float32
	SwayAmp     []float32
	SwayRate    []float32
	WaterMix    []float32 // 1 × 顶点
	Blades      TerrainInstances
	Heads       TerrainInstances
	BladeBase   int // 非花草叶条数：花茎排在最后，调花期只改 count
	FlowerCount int
}

// scatterBlades 草叶：高矮、倒幅、摆速各自抖开，一片草才不齐步走。
func scatterBlades(ctx *TileCtx, count int, height, spread, amp float64) {
	for index, spot := range Spots(ctx.Seed, count, 0.72, 0) {
		PushBlade(ctx,
			spot[0], spot[1], spot[2],
			height*(0.65+wobble(float64(index+301), ctx.Seed)*spread),
			0.014+wobble(float64(index+401), ctx.Seed)*0.008,
			0.2+wobble(float64(index+501), ctx.Seed)*0.35,
			ctx.Palette.Blade, ctx.Palette.BladeTip,
			spot[2],
			amp*(0.7+wobble(float64(index+601), ctx.Seed)*0.6),
			1.6+wobble(float64(index+701), ctx.Seed)*1.3,
		)
	}
}

// scatterFlowers 小花：五色轮着开，高矮错开（按花期随机序排）。
func scatterFlowers(ctx *TileCtx, count int, height, offset float64) {
	type rankedSpot struct {
		spot [3]float64
		rank float64
	}
	ranked := []rankedSpot{}
	for _, spot := range Spots(ctx.Seed, count, 0.72, offset) {
		ranked = append(ranked, rankedSpot{
			spot: spot,
			rank: wobble(math.Round((spot[0]+3)*97+(spot[1]+3)*31)+53, ctx.Seed),
		})
	}
	sort.SliceStable(ranked, func(i, j int) bool { return ranked[i].rank < ranked[j].rank })
	for index, item := range ranked {
		spot := item.spot
		PushFlower(ctx,
			spot[0], spot[1], spot[2],
			height*(0.75+wobble(float64(index+801), ctx.Seed)*0.5),
			ctx.Palette.Petals[index%len(ctx.Palette.Petals)], ctx.Palette.FlowerCore,
			spot[2],
			0.012+wobble(float64(index+901), ctx.Seed)*0.008,
			1.7+wobble(float64(index+101), ctx.Seed)*1.1,
		)
	}
}

// composeGrass 草地：厚草皮，草叶密、小花疏，几块深色草斑破匀。
func composeGrass(ctx *TileCtx) {
	PushTurfSlab(ctx, ctx.Surface[0], ctx.Surface[1])
	for index, spot := range Spots(ctx.Seed, 3, 0.55, 40) {
		PushPatch(ctx, spot[0], spot[1], 0.14+wobble(float64(index+131), ctx.Seed)*0.12, ctx.Surface[1])
	}
	scatterBlades(ctx, 173, 0.17, 0.7, 0.022)
	scatterFlowers(ctx, 11, 0.19, 60)
	PushChipScatter(ctx, 8, 0.045, 0.03, 80, TERRAIN_TOP_Y)
}

// composeMeadow 野花草甸：草短花密，四色花瓣轮着开。
func composeMeadow(ctx *TileCtx) {
	PushTurfSlab(ctx, ctx.Surface[0], ctx.Surface[1])
	for index, spot := range Spots(ctx.Seed, 3, 0.55, 40) {
		PushPatch(ctx, spot[0], spot[1], 0.14+wobble(float64(index+131), ctx.Seed)*0.12, ctx.Surface[1])
	}
	scatterBlades(ctx, 120, 0.11, 0.7, 0.018)
	scatterFlowers(ctx, 21, 0.13, 60)
	PushChipScatter(ctx, 6, 0.04, 0.026, 80, TERRAIN_TOP_Y)
}

// composeForest 林间地：深绿打底，苔、蘑菇、松果、枯针与几根草。
func composeForest(ctx *TileCtx) {
	PushTurfSlab(ctx, ctx.Surface[0], ctx.Surface[1])
	for index, spot := range Spots(ctx.Seed, 6, 0.55, 40) {
		PushPatch(ctx, spot[0], spot[1], 0.12+wobble(float64(index+131), ctx.Seed)*0.1, ctx.Palette.Moss)
	}
	for index, spot := range Spots(ctx.Seed, 3, 0.6, 60) {
		PushMushroom(ctx, spot[0], spot[1], 0.8+wobble(float64(index+141), ctx.Seed)*0.6)
	}
	// 松果：干草色的小块，比碎石细长
	for index, spot := range Spots(ctx.Seed, 10, 0.72, 80) {
		PushChip(ctx, spot[0], spot[1],
			0.028+wobble(float64(index+151), ctx.Seed)*0.022,
			0.02+wobble(float64(index+161), ctx.Seed)*0.014,
			ctx.Palette.SoilDark, ctx.Palette.Straw, TERRAIN_TOP_Y)
	}
	PushTuft(ctx, 0.32, -0.28, 4, 0.055, ctx.Palette.Straw, ctx.Palette.Straw, 0.01)
	PushTuft(ctx, -0.38, 0.24, 4, 0.05, ctx.Palette.Straw, ctx.Palette.Straw, 0.01)
	PushTuft(ctx, 0.1, 0.46, 3, 0.05, ctx.Palette.Straw, ctx.Palette.Straw, 0.01)
	scatterBlades(ctx, 26, 0.09, 0.6, 0.014)
}

// composeRocky 石板地：石缝露深色台面，板面凸起，缝里长苔与草。
func composeRocky(ctx *TileCtx) {
	PushTurfSlab(ctx, ctx.Surface[0], ctx.Surface[1])
	PushRockyDetail(ctx)
	scatterBlades(ctx, 22, 0.08, 0.6, 0.012)
}

// composeGravel 碎石地：沙尘底上一层碎石，三块大岩压场，干草点缀。
func composeGravel(ctx *TileCtx) {
	PushTurfSlab(ctx, ctx.Surface[0], ctx.Surface[1])
	PushGravelDetail(ctx)
	for index, spot := range Spots(ctx.Seed, 3, 0.55, 60) {
		PushChip(ctx, spot[0], spot[1],
			0.13+wobble(float64(index+221), ctx.Seed)*0.08,
			0.08+wobble(float64(index+231), ctx.Seed)*0.05,
			ctx.Palette.StoneDark, ctx.Palette.Stone, TERRAIN_TOP_Y)
	}
	for _, spot := range Spots(ctx.Seed, 10, 0.72, 80) {
		PushTuft(ctx, spot[0], spot[1], 3, 0.07, ctx.Palette.Straw, ctx.Palette.Straw, 0.012)
	}
}

// composeFlat 平地：极淡绿打底，草稀、干草与碎石点缀，不铺泥。
func composeFlat(ctx *TileCtx) {
	PushTurfSlab(ctx, ctx.Surface[0], ctx.Surface[1])
	PushChipScatter(ctx, 12, 0.05, 0.034, 60, TERRAIN_TOP_Y)
	for _, spot := range Spots(ctx.Seed, 10, 0.72, 80) {
		PushTuft(ctx, spot[0], spot[1], 3, 0.06, ctx.Palette.Straw, ctx.Palette.Straw, 0.01)
	}
	scatterBlades(ctx, 15, 0.07, 0.6, 0.012)
}

// composeLake 浅水：水面铺满、贴岸泛白，石头碎石落在浅水里，两丛芦苇吃风。
func composeLake(ctx *TileCtx) {
	PushWaterSlab(ctx, ctx.Surface[0], ctx.Surface[1], TERRAIN_TOP_Y)
	PushLakeStones(ctx, TERRAIN_TOP_Y)
	PushTuft(ctx, 0.42, -0.3, 5, 0.15, ctx.Palette.Blade, ctx.Palette.BladeTip, 0.02)
	PushTuft(ctx, -0.36, 0.34, 4, 0.12, ctx.Palette.Blade, ctx.Palette.BladeTip, 0.02)
}

// composeDeeplake 深水：一整片深水面，什么细节都不放。
func composeDeeplake(ctx *TileCtx) {
	PushWaterSlab(ctx, ctx.Surface[0], ctx.Surface[1], TERRAIN_TOP_Y)
}

// terrainTileComposers 每种地形素材的摆法：加一种就是这里多一行 + 一份画法。
var terrainTileComposers = map[string]func(*TileCtx){
	"grass-tile":    composeGrass,
	"meadow-tile":   composeMeadow,
	"forest-tile":   composeForest,
	"rocky-tile":    composeRocky,
	"gravel-tile":   composeGravel,
	"flat-tile":     composeFlat,
	"lake-tile":     composeLake,
	"deeplake-tile": composeDeeplake,
}

// compose 画一份样张：静态件的顶点与吃风件的实例记录一起出来。
func compose(id string, seed float64, palette TerrainTileColors, surface [2][3]float64) *TileCtx {
	ctx := &TileCtx{Palette: palette, Surface: surface, Seed: seed}
	terrainTileComposers[id](ctx)
	return ctx
}

// BuildTerrainTile 一批地形素材几何（TS buildTerrainTile）。
func BuildTerrainTile(id string, seed float64, palette TerrainTileColors, surface [2][3]float64) TerrainTileBatch {
	ctx := compose(id, seed, palette, surface)
	batch := TerrainTileBatch{
		Positions:   ctx.Positions,
		Colors:      ctx.Colors,
		ColorsNext:  append([]float32(nil), ctx.Colors...), // 「换之后」初始同当前
		SwayFlex:    toFloat32(ctx.Sway.Flex),
		SwayPhase:   toFloat32(ctx.Sway.Phase),
		SwayAmp:     toFloat32(ctx.Sway.Amp),
		SwayRate:    toFloat32(ctx.Sway.Rate),
		WaterMix:    ctx.WaterMix,
		Blades:      PackBlades(ctx.Blades),
		Heads:       PackHeads(ctx.Heads),
		BladeBase:   len(ctx.Blades) - len(ctx.Heads),
		FlowerCount: len(ctx.Heads),
	}
	return batch
}

// TerrainTileColorSets 一份样张换季后的颜色：静态件一份，两组实例各一份。
type TerrainTileColorSets struct {
	Surface []float64
	Blades  []float64
	Heads   []float64
}

// CollectTerrainTileColors 一份样张的全部颜色：换季 / 雪盖重算用（位置照画一遍后丢掉）。
func CollectTerrainTileColors(id string, seed float64, palette TerrainTileColors, surface [2][3]float64) TerrainTileColorSets {
	ctx := compose(id, seed, palette, surface)
	sets := TerrainTileColorSets{
		Surface: toFloat64(ctx.Colors),
		Blades:  []float64{},
		Heads:   []float64{},
	}
	for _, blade := range ctx.Blades {
		sets.Blades = append(sets.Blades,
			blade.Root[0], blade.Root[1], blade.Root[2],
			blade.Tip[0], blade.Tip[1], blade.Tip[2])
	}
	for _, head := range ctx.Heads {
		sets.Heads = append(sets.Heads,
			head.Petal[0], head.Petal[1], head.Petal[2],
			head.Core[0], head.Core[1], head.Core[2])
	}
	return sets
}

func toFloat32(in []float64) []float32 {
	out := make([]float32, len(in))
	for i, v := range in {
		out[i] = float32(v)
	}
	return out
}

func toFloat64(in []float32) []float64 {
	out := make([]float64, len(in))
	for i, v := range in {
		out[i] = float64(v)
	}
	return out
}
