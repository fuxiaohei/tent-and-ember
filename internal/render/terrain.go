package render

// terrain.go：地形季节色板（TS render/terrainPalette.ts 的移植）。
// 原型见 spike/season/terrain.go（P3.3 毛坯；这里按生产形态适配：常量从
// resources/render/terrain-seasons.json 装载——与 testdata/golden/render/ 同一份文件，
// 由 tools/export-gltf/export.mjs 烘出，对拍测试逐字节钉两者一致）。
//
// 色彩空间的坑（照 three 的实现抄，ADR-004 §2）：
//   - 十六进制是 sRGB，顶点色要线性值：sRGB → 线性按 ColorManagement.SRGBToLinear；
//   - 季节色相变换在 **sRGB 空间**做 HSL（getHSL/setHSL 的 SRGBColorSpace 路），做完再转回线性；
//     石头（rocky / gravel）只跟两成，那一次 lerp 在线性空间做。

import (
	"fmt"
	"math"
	"strconv"

	"tiny-town-go/internal/sim"
)

// hexColor 是 terrain-seasons.json 里的 { hex, rgb }：rgb 是 TS 算出的线性值，Go 侧从 hex 重算后对拍。
type hexColor struct {
	Hex string     `json:"hex"`
	RGB [3]float64 `json:"rgb"`
}

// seasonShift 是一季对地面色的变换：hue 为 nil = 不换色相（春夏就是原色）。
type seasonShift struct {
	Hue        *float64 `json:"hue"`
	Saturation float64  `json:"saturation"`
	Lift       float64  `json:"lift"`
}

// terrainSeasons 是 resources/render/terrain-seasons.json（= testdata/golden/render/terrain-seasons.json）。
// Cells / LakePairSum 只有 golden 对拍用；运行时只读 Constants。
type terrainSeasons struct {
	Note      string   `json:"note"`
	Seasons   []string `json:"seasons"`
	Constants struct {
		SeasonFadeSeconds  float64                `json:"seasonFadeSeconds"`
		FlatEarthSalt      uint32                 `json:"flatEarthSalt"`
		LakeDeepenSalt     uint32                 `json:"lakeDeepenSalt"`
		SeasonGroundShift  map[string]seasonShift `json:"seasonGroundShift"`
		SeasonGroundWeight map[string]float64     `json:"seasonGroundWeight"`
		TerrainColors      map[string]hexColor    `json:"terrainColors"`
		FlatEarth          hexColor               `json:"flatEarth"`
		FlatAutumn         hexColor               `json:"flatAutumn"`
		FlatEarthAutumn    hexColor               `json:"flatEarthAutumn"`
		FlatWinter         hexColor               `json:"flatWinter"`
		FlatEarthWinter    hexColor               `json:"flatEarthWinter"`
		LakeDeepen         hexColor               `json:"lakeDeepen"`
		LakeFrozen         hexColor               `json:"lakeFrozen"`
		LakeFrozenDeepen   hexColor               `json:"lakeFrozenDeepen"`
		DeepLakeFrozen     hexColor               `json:"deepLakeFrozen"`
	} `json:"constants"`
	Cells []struct {
		Col    int                              `json:"col"`
		Row    int                              `json:"row"`
		Seed   uint32                           `json:"seed"`
		Jitter float64                          `json:"jitter"`
		Colors map[string]map[string][3]float64 `json:"colors"`
	} `json:"cells"`
	LakePairSum map[string][3]float64 `json:"lakePairSum"`
}

// terrainPalette 是色板：常量 + 缓存。
type terrainPalette struct {
	flatEarthSalt  uint32
	lakeDeepenSalt uint32
	shift          map[string]seasonShift
	weight         map[string]float64
	hex            map[string]string
	linearCache    map[string][3]float64
	seasonalCache  map[string][3]float64
}

func newTerrainPalette(g *terrainSeasons) *terrainPalette {
	p := &terrainPalette{
		flatEarthSalt:  g.Constants.FlatEarthSalt,
		lakeDeepenSalt: g.Constants.LakeDeepenSalt,
		shift:          g.Constants.SeasonGroundShift,
		weight:         g.Constants.SeasonGroundWeight,
		hex:            map[string]string{},
		linearCache:    map[string][3]float64{},
		seasonalCache:  map[string][3]float64{},
	}
	for name, color := range g.Constants.TerrainColors {
		p.hex["terrain:"+name] = color.Hex
	}
	p.hex["flatEarth"] = g.Constants.FlatEarth.Hex
	p.hex["flatAutumn"] = g.Constants.FlatAutumn.Hex
	p.hex["flatEarthAutumn"] = g.Constants.FlatEarthAutumn.Hex
	p.hex["flatWinter"] = g.Constants.FlatWinter.Hex
	p.hex["flatEarthWinter"] = g.Constants.FlatEarthWinter.Hex
	p.hex["lakeDeepen"] = g.Constants.LakeDeepen.Hex
	p.hex["lakeFrozen"] = g.Constants.LakeFrozen.Hex
	p.hex["lakeFrozenDeepen"] = g.Constants.LakeFrozenDeepen.Hex
	p.hex["deepLakeFrozen"] = g.Constants.DeepLakeFrozen.Hex
	return p
}

// linearOf 是 sRGB 十六进制 → 线性三元组（同色只转一次）。
func (p *terrainPalette) linearOf(key string) [3]float64 {
	if cached, ok := p.linearCache[key]; ok {
		return cached
	}
	hex, ok := p.hex[key]
	if !ok {
		panic(fmt.Sprintf("terrainPalette: 没有色 %q", key))
	}
	out := hexLinear(hex)
	p.linearCache[key] = out
	return out
}

// hexLinear 是 sRGB 十六进制 → 线性三元组（three 的 `new Color('#rrggbb')`）。
func hexLinear(hex string) [3]float64 {
	if len(hex) != 7 || hex[0] != '#' {
		panic(fmt.Sprintf("hexLinear: %q 不是 #rrggbb", hex))
	}
	var out [3]float64
	for channel := 0; channel < 3; channel++ {
		value, err := strconv.ParseUint(hex[1+channel*2:3+channel*2], 16, 8)
		if err != nil {
			panic(fmt.Sprintf("hexLinear: %q 不是 #rrggbb", hex))
		}
		out[channel] = srgbToLinear(float64(value) / 255)
	}
	return out
}

// colorOf 是某一格某一季的地形色（TS colorOf）。
func (p *terrainPalette) colorOf(terrain sim.Terrain, col, row int, seed uint32, season sim.SeasonKind) [3]float64 {
	switch terrain {
	case sim.TerrainFlat:
		earth := sim.Hash2(uint32(col), uint32(row), seed^p.flatEarthSalt) < 0.5
		switch season {
		case "autumn":
			if earth {
				return p.linearOf("flatEarthAutumn")
			}
			return p.linearOf("flatAutumn")
		case "winter":
			if earth {
				return p.linearOf("flatEarthWinter")
			}
			return p.linearOf("flatWinter")
		}
		if earth {
			return p.linearOf("flatEarth")
		}
		return p.linearOf("terrain:flat")
	case sim.TerrainLake:
		deepen := sim.Hash2(uint32(col), uint32(row), seed^p.lakeDeepenSalt) < 0.5
		if sim.IsFrozenSeason(season) {
			if deepen {
				return p.linearOf("lakeFrozenDeepen")
			}
			return p.linearOf("lakeFrozen")
		}
		if deepen {
			return p.linearOf("lakeDeepen")
		}
		return p.linearOf("terrain:lake")
	case sim.TerrainDeepLake:
		if sim.IsFrozenSeason(season) {
			return p.linearOf("deepLakeFrozen")
		}
		return p.linearOf("terrain:deeplake")
	}
	return p.seasonalTerrain(terrain, season)
}

// seasonalTerrain 是绿阶与石滩的季节色：同一套色的色相变换，明暗顺序不动。
func (p *terrainPalette) seasonalTerrain(terrain sim.Terrain, season sim.SeasonKind) [3]float64 {
	key := string(season) + ":" + string(terrain)
	if cached, ok := p.seasonalCache[key]; ok {
		return cached
	}
	base := p.linearOf("terrain:" + string(terrain))
	out := base
	if shift, ok := p.shift[string(season)]; ok && shift.Hue != nil {
		// TS 取出色相后不用（直接换成季节的目标色相），这里也一样丢掉
		_, s, l := rgbToHSL(linearToSrgb(base[0]), linearToSrgb(base[1]), linearToSrgb(base[2]))
		nr, ng, nb := hslToRGB(euclideanModulo(*shift.Hue/360, 1), clamp01(s*shift.Saturation), clamp01(l+(0.97-l)*shift.Lift))
		out = [3]float64{srgbToLinear(nr), srgbToLinear(ng), srgbToLinear(nb)}
		if weight, ok := p.weight[string(terrain)]; ok && weight < 1 {
			for channel := range out {
				out[channel] += (base[channel] - out[channel]) * (1 - weight)
			}
		}
	}
	p.seasonalCache[key] = out
	return out
}

// groundJitter 是地面微噪：同一地形色按格哈希 ±2% 明度抖动（TS groundJitter）。
func groundJitter(col, row int, seed uint32) float64 {
	return 1 + (sim.Hash2(uint32(col+7), uint32(row+13), seed^0x5bd1e995)-0.5)*0.04
}

// lakePairSum 是两档浅水色的和：湖面材质靠它把一格换到「另一档」（冻上时换成冰面那一对）。
func (p *terrainPalette) lakePairSum(season sim.SeasonKind) [3]float64 {
	shallow, deepen := p.linearOf("terrain:lake"), p.linearOf("lakeDeepen")
	if sim.IsFrozenSeason(season) {
		shallow, deepen = p.linearOf("lakeFrozen"), p.linearOf("lakeFrozenDeepen")
	}
	return [3]float64{shallow[0] + deepen[0], shallow[1] + deepen[1], shallow[2] + deepen[2]}
}

// —— three 的色彩与 HSL（ColorManagement / Color.getHSL / Color.setHSL 逐行照抄） ——

func srgbToLinear(c float64) float64 {
	if c < 0.04045 {
		return c * 0.0773993808
	}
	return math.Pow(c*0.9478672986+0.0521327014, 2.4)
}

func linearToSrgb(c float64) float64 {
	if c < 0.0031308 {
		return c * 12.92
	}
	return 1.055*math.Pow(c, 0.41666) - 0.055
}

func clamp01(v float64) float64 { return math.Max(0, math.Min(1, v)) }

func euclideanModulo(n, m float64) float64 {
	return math.Mod(math.Mod(n, m)+m, m)
}

func rgbToHSL(r, g, b float64) (h, s, l float64) {
	max := math.Max(r, math.Max(g, b))
	min := math.Min(r, math.Min(g, b))
	l = (min + max) / 2
	if min == max {
		return 0, 0, l
	}
	delta := max - min
	if l <= 0.5 {
		s = delta / (max + min)
	} else {
		s = delta / (2 - max - min)
	}
	switch max {
	case r:
		h = (g - b) / delta
		if g < b {
			h += 6
		}
	case g:
		h = (b-r)/delta + 2
	case b:
		h = (r-g)/delta + 4
	}
	return h / 6, s, l
}

func hslToRGB(h, s, l float64) (r, g, b float64) {
	if s == 0 {
		return l, l, l
	}
	p := l * (1 + s)
	if l > 0.5 {
		p = l + s - l*s
	}
	q := 2*l - p
	return hue2rgb(q, p, h+1.0/3.0), hue2rgb(q, p, h), hue2rgb(q, p, h-1.0/3.0)
}

func hue2rgb(p, q, t float64) float64 {
	if t < 0 {
		t += 1
	}
	if t > 1 {
		t -= 1
	}
	if t < 1.0/6.0 {
		return p + (q-p)*6*t
	}
	if t < 0.5 {
		return q
	}
	if t < 2.0/3.0 {
		return p + (q-p)*(2.0/3.0-t)
	}
	return p
}
