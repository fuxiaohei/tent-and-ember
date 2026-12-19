// Package icons 是 P5.1 的图标集：TS src/ui/icons.tsx（24×24 线性图标）与
// src/ui/buildMarks.tsx（48×48 建筑图）烘焙的 SVG 资产（svg/ 一图一文件，
// go:embed 打包——assets/fonts 同款惯例）+ 语义映射（资源 / 年景 / 天气 / 季节）
// + 分桶（catalog.json，素材页 Icons 用）。
//
// 烘焙：node tools/bake-icons/bake.mjs（TS v0.4.16 @a6b4819 冻结拷贝）。图标是纯静态
// JSX，烘焙只做逐属性同源的序列化（根 svg 去 width/height + 补 xmlns），
// 参考仓升级时重烘。产物是标准 .svg 文件：随处可开、可与 TS 侧直接 diff。
//
// 画法：线条图标描边是 currentColor，core.Icon 染成文本色（工具/状态图标
// 颜色不写死，跟外层按钮走——TS 头注同款）；建筑图与资源图标自带颜色，
// core.SVGView 原样画。尺寸由调用方给（TS 的 size prop 缺省 18/60 不进文档）。
package icons

import (
	"embed"
	"encoding/json"
	"io/fs"
	"strings"
	"sync"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
)

//go:embed svg
var svgFS embed.FS

// catalogEntry 是 catalog.json 的一条分桶（数组保序：TS ICON_GROUP_IDS 顺序）。
type catalogEntry struct {
	ID    string   `json:"id"`
	Names []string `json:"names"`
}

var (
	loadOnce sync.Once
	iconSVGs map[string]*core.SVG
	markSVGs map[string]*core.SVG
	catalog  []catalogEntry
)

// load 解包 svg/ 目录（懒加载一次常驻：76 个小文档毫秒级）。
func load() {
	loadOnce.Do(func() {
		iconSVGs = loadDir("svg/icons")
		markSVGs = loadDir("svg/marks")
		data, err := svgFS.ReadFile("svg/catalog.json")
		if err != nil {
			panic("icons: 读 catalog.json：" + err.Error())
		}
		if err := json.Unmarshal(data, &catalog); err != nil {
			panic("icons: 解析 catalog.json：" + err.Error())
		}
	})
}

// loadDir 把一个目录的 .svg 解析成表（键 = 文件名去 .svg）。
func loadDir(dir string) map[string]*core.SVG {
	entries, err := fs.ReadDir(svgFS, dir)
	if err != nil {
		panic("icons: 读目录 " + dir + "：" + err.Error())
	}
	out := make(map[string]*core.SVG, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".svg") {
			continue
		}
		data, err := svgFS.ReadFile(dir + "/" + entry.Name())
		if err != nil {
			panic("icons: 读 " + entry.Name() + "：" + err.Error())
		}
		out[strings.TrimSuffix(entry.Name(), ".svg")] = core.MustParseSVG(data)
	}
	return out
}

// SVG 是 24×24 线性图标文档（TS IconXxx 去掉 Icon 前缀，如 "Pan"）；nil = 没这名。
func SVG(name string) *core.SVG {
	load()
	return iconSVGs[name]
}

// MarkSVG 是 48×48 建筑图文档（BUILDING_MARKS 的建筑 id）；
// nil = 这座建筑还没有图（大营 / 植树伐木场 / 商队出现点，TS 同款缺）。
func MarkSVG(building string) *core.SVG {
	load()
	return markSVGs[building]
}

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
	"clay":        "Clay",
	"brick":       "Brick",
	"metal":       "Metal",
	"tools":       "Tools",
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

// —— 分桶（TS iconCatalog.ts：素材页 Icons 四档）——

// Group 是图标分桶 id。
type Group string

const (
	GroupGeneral   Group = "general"
	GroupResources Group = "resources"
	GroupBuildings Group = "buildings"
	GroupTech      Group = "tech"
)

// Groups 是分桶顺序（TS ICON_GROUP_IDS：侧栏从上到下）。
func Groups() []Group {
	load()
	out := make([]Group, 0, len(catalog))
	for _, c := range catalog {
		out = append(out, Group(c.ID))
	}
	return out
}

// Names 是一档里的图标名（TS ICON_NAMES 原序：字母排）。
func Names(g Group) []string {
	load()
	for _, c := range catalog {
		if c.ID == string(g) {
			return append([]string(nil), c.Names...)
		}
	}
	return nil
}
