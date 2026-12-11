// Package icons 是 P5.1 的图标集：TS src/ui/icons.tsx（24×24 线性图标）与
// src/ui/buildMarks.tsx（48×48 建筑图）烘焙的 SVG 文档 + 语义映射
// （资源 / 年景 / 天气 / 季节）+ 分桶（iconCatalog.ts，素材页 Icons 用）。
//
// 烘焙：node tools/bake-icons/bake.mjs（TS@ff0bfb4 冻结拷贝）。图标是纯静态
// JSX，烘焙只做逐属性同源的序列化（根 svg 去 width/height + 补 xmlns），
// 产物在 svgdata_gen.go，参考仓升级时重烘。
//
// 画法：线条图标描边是 currentColor，core.Icon 染成文本色（工具/状态图标
// 颜色不写死，跟外层按钮走——TS 头注同款）；建筑图与资源图标自带颜色，
// core.SVGView 原样画。尺寸由调用方给（TS 的 size prop 缺省 18/60 不进文档）。
package icons

import (
	"sync"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
)

// —— 文档注册表（svgdata_gen.go 是烘焙产物）——

var (
	iconOnce sync.Once
	iconSVGs map[string]*core.SVG
	markOnce sync.Once
	markSVGs map[string]*core.SVG
)

func allIcons() map[string]*core.SVG {
	iconOnce.Do(func() {
		iconSVGs = make(map[string]*core.SVG, len(iconDocs))
		for name, doc := range iconDocs {
			iconSVGs[name] = core.MustParseSVG([]byte(doc))
		}
	})
	return iconSVGs
}

func allMarks() map[string]*core.SVG {
	markOnce.Do(func() {
		markSVGs = make(map[string]*core.SVG, len(markDocs))
		for name, doc := range markDocs {
			markSVGs[name] = core.MustParseSVG([]byte(doc))
		}
	})
	return markSVGs
}

// SVG 是 24×24 线性图标文档（TS IconXxx 去掉 Icon 前缀，如 "Pan"）；nil = 没这名。
func SVG(name string) *core.SVG { return allIcons()[name] }

// MarkSVG 是 48×48 建筑图文档（BUILDING_MARKS 的建筑 id）；
// nil = 这座建筑还没有图（大营 / 植树伐木场 / 商队出现点，TS 同款缺）。
func MarkSVG(building string) *core.SVG { return allMarks()[building] }

// Icon 画一枚线性图标（current色跟文本色），size 是点值。
func Icon(name string, size core.Points) core.Node {
	return core.Icon{SVG: SVG(name), Style: core.Style{Width: core.Pt(size), Height: core.Pt(size)}}
}

// Mark 画一张建筑图（原色），size 是点值。
func Mark(building string, size core.Points) core.Node {
	return core.SVGView{SVG: MarkSVG(building), Style: core.Style{Width: core.Pt(size), Height: core.Pt(size)}}
}

// —— 语义映射（TS resourceIcon / omenIcon / weatherIcon / seasonOptions 同款）——

// resourceIconMap 是资源种类 → 图标（TS resourceIcon.tsx ICONS）。
var resourceIconMap = map[string]string{
	"wood":        "Wood",
	"stone":       "Stone",
	"food":        "Apple",
	"fish":        "Fish",
	"plank":       "Plank",
	"smoked-fish": "SmokedFish",
	"coin":        "Coin",
}

// omenIconMap 是年景 → 图标（TS omenIcon.tsx ICONS：贴着天气劲儿取）。
var omenIconMap = map[sim.Omen]string{
	sim.OmenColdSpring:  "Snow",
	sim.OmenFishBoom:    "Fish",
	sim.OmenFishFamine:  "Sun",
	sim.OmenAutumnRain:  "Rain",
	sim.OmenWarmWinter:  "Sun",
	sim.OmenHarshWinter: "Snow",
}

// weatherIconMap 是天气 → 图标（TS weatherIcon.tsx WEATHER_ICONS）。
var weatherIconMap = map[sim.Weather]string{
	"sunny":  "Sun",
	"cloudy": "Cloud",
	"rain":   "Rain",
	"snow":   "Snow",
}

// seasonIconMap 是季节 → 图标（TS seasonOptions.ts SEASON_ICONS）。
var seasonIconMap = map[sim.SeasonKind]string{
	"spring": "Sprout",
	"summer": "Sun",
	"autumn": "Leaf",
	"winter": "Snow",
}

// ResourceSVG 资源图标；nil = 没这种资源。
func ResourceSVG(kind string) *core.SVG { return SVG(resourceIconMap[kind]) }

// OmenSVG 年景图标。
func OmenSVG(id sim.Omen) *core.SVG { return SVG(omenIconMap[id]) }

// WeatherSVG 天气图标。
func WeatherSVG(w sim.Weather) *core.SVG { return SVG(weatherIconMap[w]) }

// SeasonSVG 季节图标。
func SeasonSVG(s sim.SeasonKind) *core.SVG { return SVG(seasonIconMap[s]) }

// —— 分桶（TS iconCatalog.ts：素材页 Icons 四档，键序 = 侧栏顺序）——

// Group 是图标分桶 id。
type Group string

const (
	GroupGeneral   Group = "general"
	GroupResources Group = "resources"
	GroupBuildings Group = "buildings"
	GroupTech      Group = "tech"
)

// Groups 是四档从上到下的顺序（TS ICON_GROUP_IDS）。
func Groups() []Group {
	return []Group{GroupGeneral, GroupResources, GroupBuildings, GroupTech}
}

// Names 是一档里的图标名（TS ICON_NAMES 原序：字母排）。
func Names(g Group) []string {
	return append([]string(nil), catalogGroups[string(g)]...)
}
