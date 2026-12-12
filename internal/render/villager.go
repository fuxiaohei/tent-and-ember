// 村民行头配方与头像色（P4.5-1）：一份种子抽一套行头（体型 / 肤色 / 发型发色 /
// 帽子 / 上装 / 裤鞋 / 随身件），再把色板下标解析成色值。
//
// 1:1 移植 TS `models/villager/villagerRecipe.ts` + `villagerSwatch.ts`：
// `mulberry32` 的抽取顺序就是字段顺序（帽子最先抽），色板与体型参数从
// villager.json 读（与 TS 同源），256 种子 golden 逐字段对拍
// （testdata/golden/models/villager-recipes.json，TS 原样输出）。
package render

import (
	"fmt"

	"tiny-town-go/internal/assets"
	"tiny-town-go/internal/sim"
)

// 行头词表（TS villagerStyle.ts 的 VILLAGER_*，顺序即抽取权重）。
var (
	villagerHats   = []string{"bare", "straw", "cap", "bandana", "wide"}
	villagerHairs  = []string{"short", "bun", "tail"}
	villagerCoats  = []string{"shirt", "patched", "apron"}
	villagerFeet   = []string{"shoe", "bare"}
	villagerPacks  = []string{"none", "basket", "pouch"}
	villagerBuilds = []string{"slim", "regular", "stout"}
)

// VillagerRecipe 一个村民的整套行头；颜色都是色板下标。
type VillagerRecipe struct {
	Seed      uint32
	Build     string
	Skin      int
	Hair      string
	HairColor int
	Hat       string
	HatColor  int
	Coat      string
	Shirt     int
	Pants     int
	Foot      string
	Shoe      int
	Pack      string
}

// VillagerSwatch 头像要用的颜色与体型（CSS 色值 + 横向缩放）。
type VillagerSwatch struct {
	Skin     string
	Hair     string
	HairKind string
	Shirt    string
	Coat     string
	Hat      string
	HatColor *string // 不戴帽子（bare）为 nil
	Trim     string
	Blush    string
	Girth    float64
}

// pick 从表里抽一项：floor(random() * len)。
func pick(random func() float64, values []string) string {
	return values[int(random()*float64(len(values)))]
}

// villagerRecipeOf 种子 → 一套行头；确定性可回放（抽取顺序 = 字段顺序，帽子最先）。
func villagerRecipeOf(seed uint32) VillagerRecipe {
	random := sim.Mulberry32(seed)
	hat := pick(random, villagerHats)
	return VillagerRecipe{
		Seed:      seed,
		Build:     pick(random, villagerBuilds),
		Skin:      int(random() * 4),
		Hair:      pick(random, villagerHairs),
		HairColor: int(random() * 5),
		Hat:       hat,
		HatColor:  int(random() * float64(hatColorLen(hat))),
		Coat:      pick(random, villagerCoats),
		Shirt:     int(random() * 7),
		Pants:     int(random() * 5),
		Foot:      pick(random, villagerFeet),
		Shoe:      int(random() * 2),
		Pack:      pick(random, villagerPacks),
	}
}

// hatColorLen 帽色档数：bare 是空表（不戴帽子，下标恒 0）。
func hatColorLen(hat string) int {
	if hat == "bare" {
		return 1 // floor(random()*0) 会是 NaN：TS 里 HAT_COLORS.bare=[]、下标恒 0
	}
	return len(villagerPalette().Hat[hat])
}

// VillagerSwatchOf 同一种子的头像色（与三维模型共用一份配方和色板）。
// 导出给 UI 名片头像用（VillagerAvatar）：头像与场景小人必须同一份行头。
func VillagerSwatchOf(seed uint32) VillagerSwatch {
	recipe := villagerRecipeOf(seed)
	pal := villagerPalette()
	hatColor := ""
	if recipe.Hat != "bare" {
		hatColor = pal.Hat[recipe.Hat][recipe.HatColor].Hex
	}
	out := VillagerSwatch{
		Skin:     pal.Skin[recipe.Skin].Hex,
		Hair:     pal.Hair[recipe.HairColor].Hex,
		HairKind: recipe.Hair,
		Shirt:    pal.Shirt[recipe.Shirt].Hex,
		Coat:     recipe.Coat,
		Hat:      recipe.Hat,
		Trim:     villagerKit().Swatch.Trim,
		Blush:    villagerKit().Swatch.Blush,
		Girth:    villagerKit().Skeleton.Builds[recipe.Build].Girth,
	}
	if recipe.Hat != "bare" {
		out.HatColor = &hatColor
	}
	return out
}

// ---- 套件缓存（villager.json 由宿主装载一次）----

var villagerKitCache *assets.VillagerIndex

// setVillagerKit 注入装载好的 villager.json（场景初始化时一次）。
func setVillagerKit(index *assets.VillagerIndex) {
	villagerKitCache = index
}

func villagerKit() *assets.VillagerIndex {
	if villagerKitCache == nil {
		panic("render: villager.json 未装载（先 setVillagerKit）")
	}
	return villagerKitCache
}

func villagerPalette() assets.VillagerPalettes {
	return villagerKit().Palettes
}

// check 配方字段的自检入口（golden 测试用）：字段值必须落在词表 / 色板内。
func (r VillagerRecipe) check() error {
	in := func(v string, table []string) bool {
		for _, t := range table {
			if t == v {
				return true
			}
		}
		return false
	}
	if !in(r.Build, villagerBuilds) {
		return fmt.Errorf("build 越界：%q", r.Build)
	}
	if !in(r.Hat, villagerHats) {
		return fmt.Errorf("hat 越界：%q", r.Hat)
	}
	return nil
}
