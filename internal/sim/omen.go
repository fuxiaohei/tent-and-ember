package sim

// omen.go（TS core/omen 1:1）：年景——一年一个，只在所属季生效。
// 纯数据与纯函数：按「地图种子 + 年」哈希摇，同局可复现，不入档。

// Omen 是年景 id（TS Omen 联合类型）。
type Omen = string

// 六种年景（TS Omen）。
const (
	OmenColdSpring  Omen = "cold-spring"
	OmenFishBoom    Omen = "fish-boom"
	OmenFishFamine  Omen = "fish-famine"
	OmenAutumnRain  Omen = "autumn-rain"
	OmenWarmWinter  Omen = "warm-winter"
	OmenHarshWinter Omen = "harsh-winter"
)

// OmenWeight 是年景与它的摇号权重（TS OMEN_WEIGHTS 条目）。
type OmenWeight struct {
	Omen   Omen
	Weight int
}

// OmenWeights 是六种年景的摇号权重：冬季两种加倍（过冬是重点），合计 8 份。
var OmenWeights = []OmenWeight{
	{OmenColdSpring, 1},
	{OmenFishBoom, 1},
	{OmenFishFamine, 1},
	{OmenAutumnRain, 1},
	{OmenWarmWinter, 2},
	{OmenHarshWinter, 2},
}

// OmenTotalWeight 是摇号总份数（TS OMEN_TOTAL_WEIGHT）。
const OmenTotalWeight = 8

// OmenSeasons 是年景属于哪一季：只有那一季生效（TS OMEN_SEASONS）。
var OmenSeasons = map[Omen]SeasonKind{
	OmenColdSpring:  "spring",
	OmenFishBoom:    "summer",
	OmenFishFamine:  "summer",
	OmenAutumnRain:  "autumn",
	OmenWarmWinter:  "winter",
	OmenHarshWinter: "winter",
}

// OmenSalt 是年景摇号盐（TS OMEN_SALT）。
const OmenSalt = 7417

// OmenOf 某一年的年景：同局可复现，不入档（TS omenOf；盐随年走）。
func OmenOf(mapSeed uint32, year int) Omen {
	roll := HashUnit(mapSeed, OmenSalt+uint32(year)) * OmenTotalWeight
	acc := 0.0
	for _, entry := range OmenWeights {
		acc += float64(entry.Weight)
		if roll < acc {
			return entry.Omen
		}
	}
	return OmenHarshWinter
}

// OmenSeasonOf 年景属于哪一季（TS omenSeasonOf）。
func OmenSeasonOf(omen Omen) SeasonKind {
	return OmenSeasons[omen]
}

// FuelRateOf 年景的柴火乘数：暖冬 0.7 / 严冬 1.3，其余 1（TS fuelRateOf）。
func FuelRateOf(omen Omen) float64 {
	if omen == OmenWarmWinter {
		return OmenFuelWarm
	}
	if omen == OmenHarshWinter {
		return OmenFuelHarsh
	}
	return 1
}

// ActiveOmenOf 当前季生效的年景：不属当季 ok=false（TS production/omen 的 activeOmenOf）。
func ActiveOmenOf(seed uint32, seconds float64) (Omen, bool) {
	cal := CalendarAt(seconds)
	omen := OmenOf(seed, cal.Year)
	if OmenSeasonOf(omen) == cal.Season {
		return omen, true
	}
	return "", false
}
