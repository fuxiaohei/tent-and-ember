package render

// tilepalette.go（P9.3）：地形素材配色（TS models/terrain/tilePalette.ts 1:1）——
// 草 / 花 / 苔 / 石 / 泥 / 雪按「角色」分色，四季各一套；换季只换这份色板、
// 雪盖只提 snow 强度，几何不重建（颜色烘在顶点色里）。顶点色按线性工作空间提交。

// TerrainTileColors 一张地形素材用到的颜色（线性工作空间三分量）。
type TerrainTileColors struct {
	Blade      [3]float64    // 草叶的根色
	BladeTip   [3]float64    // 草叶的尖色
	Petals     [4][3]float64 // 花瓣的几档颜色
	FlowerCore [3]float64    // 花心
	Soil       [3]float64    // 泥土：侧壁、土块与落叶层
	SoilDark   [3]float64
	Stone      [3]float64 // 石面、石缝与苔
	StoneDark  [3]float64
	Moss       [3]float64
	Straw      [3]float64 // 干草、枯叶与松针
	Cap        [3]float64 // 蘑菇伞面与伞柄
	Stem       [3]float64
	Snow       float64 // 雪盖强度 0~1：地面、石顶、草尖往雪色描的份额
}

// kit/palette.ts 的引用色（PALETTE.dirt/soilDark/stone/stoneDark/wheatStalk/fruit）。
var (
	paletteDirt       = hexLinear("#c8b58d")
	paletteSoilDark   = hexLinear("#ab9068")
	paletteStone      = hexLinear("#b0a594")
	paletteStoneDark  = hexLinear("#8a7f70")
	paletteWheatStalk = hexLinear("#c9a95a")
	paletteFruit      = hexLinear("#d44e36")
)

// petalsSpring 四季共用的春花花瓣（winter/autumn 各有全套）。
var petalsSpring = [4][3]float64{
	hexLinear("#fff4e0"), hexLinear("#f5c83a"), hexLinear("#ee7f9a"), hexLinear("#a98fe8"),
}

// terrainTileSeasonColors 四季的地形素材色板：春花、夏深、秋枯、冬冷。
var terrainTileSeasonColors = map[string]TerrainTileColors{
	"spring": {
		Blade:      hexLinear("#6fae45"),
		BladeTip:   hexLinear("#c9e268"),
		Petals:     petalsSpring,
		FlowerCore: hexLinear("#f0a32e"),
		Soil:       paletteDirt,
		SoilDark:   paletteSoilDark,
		Stone:      paletteStone,
		StoneDark:  paletteStoneDark,
		Moss:       hexLinear("#6f9f48"),
		Straw:      paletteWheatStalk,
		Cap:        paletteFruit,
		Stem:       hexLinear("#e8dcc2"),
		Snow:       0,
	},
	"summer": {
		Blade:      hexLinear("#5f9e3f"),
		BladeTip:   hexLinear("#b8d867"),
		Petals:     petalsSpring,
		FlowerCore: hexLinear("#f0a32e"),
		Soil:       hexLinear("#c2a878"),
		SoilDark:   hexLinear("#a28559"),
		Stone:      paletteStone,
		StoneDark:  paletteStoneDark,
		Moss:       hexLinear("#5f923f"),
		Straw:      hexLinear("#c3a14c"),
		Cap:        paletteFruit,
		Stem:       hexLinear("#e2d5b8"),
		Snow:       0,
	},
	"autumn": {
		Blade:    hexLinear("#c3a14c"),
		BladeTip: hexLinear("#ebcd7c"),
		Petals: [4][3]float64{
			hexLinear("#f5ecd2"), hexLinear("#eaa22f"), hexLinear("#d0702c"), hexLinear("#c99ac0"),
		},
		FlowerCore: hexLinear("#c08628"),
		Soil:       hexLinear("#bb9c72"),
		SoilDark:   hexLinear("#9d7f58"),
		Stone:      paletteStone,
		StoneDark:  paletteStoneDark,
		Moss:       hexLinear("#a39440"),
		Straw:      hexLinear("#d6b46a"),
		Cap:        hexLinear("#b06a3c"),
		Stem:       hexLinear("#d9c9a4"),
		Snow:       0,
	},
	"winter": {
		Blade:    hexLinear("#a8b8a2"),
		BladeTip: hexLinear("#d4dfd0"),
		Petals: [4][3]float64{
			hexLinear("#e6e2d8"), hexLinear("#d9c98e"), hexLinear("#cf9a9a"), hexLinear("#b3a8c9"),
		},
		FlowerCore: hexLinear("#b9a274"),
		Soil:       hexLinear("#b3a68c"),
		SoilDark:   hexLinear("#968a72"),
		Stone:      paletteStone,
		StoneDark:  paletteStoneDark,
		Moss:       hexLinear("#8fa189"),
		Straw:      hexLinear("#c3bda6"),
		Cap:        hexLinear("#a5746a"),
		Stem:       hexLinear("#d5cbb4"),
		Snow:       0,
	},
}

// TerrainTileColorsOf 当季色板：snow 是雪盖档（素材页的「冬雪」用），只提雪盖强度。
func TerrainTileColorsOf(season string, snow bool) TerrainTileColors {
	palette := terrainTileSeasonColors[season]
	if snow {
		palette.Snow = 1
	}
	return palette
}
