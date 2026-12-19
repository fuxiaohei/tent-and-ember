package sim

// 天气档位（TS core/weather 1:1）：晴天、多云、雨、雪。

// Weathers 是天气档位。
var Weathers = []string{"sunny", "cloudy", "rain", "snow"}

// Weather 是天气名。
type Weather = string

// DefaultWeather 是开局天气。
const DefaultWeather Weather = "sunny"

// WeatherFadeSeconds 是切天气的淡入 / 淡出时长（现实秒）：云影与降水共用。
const WeatherFadeSeconds = 1.6

// CloudCoverageOf 是云影的覆盖面积倍率：多云是基准。
// 雨与雪影子整体放大后，盖住的地块比多云多两成（面积约 ×1.32，边长按开方放大）。
func CloudCoverageOf(weather Weather) float64 {
	if weather == "rain" || weather == "snow" {
		return 1.32
	}
	return 1
}

// —— 天气过程 ——
//
// 天气以「过程」滚动：换季那一拍重开过程，时长 0.5~2 游戏天均匀，
// 切换落在不规则时刻；同局可复现，不入档，仍只是表现层（TS core/weather）。

// SpellDaysMin/Max 是过程时长带（游戏天）：均匀摇。
const (
	SpellDaysMin = 0.5
	SpellDaysMax = 2
	// SpellSalt 是摇号盐。
	SpellSalt = 9227
)

// BaseWeights 是每季的基础配比（晴 / 多云 / 雨 / 雪，和 = 1）。
// 硬常识：冬天不下雨（雨全并成雪），雪只在冬；年景里的倒春寒才把雪带进春。
var BaseWeights = map[SeasonKind][4]float64{
	"spring": {0.45, 0.35, 0.2, 0},
	"summer": {0.5, 0.3, 0.2, 0},
	"autumn": {0.45, 0.35, 0.2, 0},
	"winter": {0.45, 0.35, 0, 0.2},
}

// OmenWeatherWeights 是年景在自己那一季换上的天气配比（同序）：每条年景都有看得见的天气。
// 注意与 OmenWeights（omen.go，年景摇号权重）不是一回事——TS 两处同名 OMEN_WEIGHTS。
var OmenWeatherWeights = map[Omen][4]float64{
	"cold-spring":  {0.25, 0.35, 0.15, 0.25},
	"fish-boom":    {0.25, 0.45, 0.3, 0},
	"fish-famine":  {0.7, 0.25, 0.05, 0},
	"autumn-rain":  {0.15, 0.3, 0.55, 0},
	"warm-winter":  {0.65, 0.3, 0, 0.05},
	"harsh-winter": {0.2, 0.3, 0, 0.5},
}

// WeatherSpell 是一个天气过程：起（含）到止（不含），换季那一拍必然换过程。
type WeatherSpell struct {
	Weather Weather
	Start   float64
	End     float64
}

func pickWeather(weights [4]float64, rng func() float64) Weather {
	roll := rng()
	acc := 0.0
	for index := 0; index < len(Weathers); index++ {
		acc += weights[index]
		if roll < acc {
			return Weathers[index]
		}
	}
	return "sunny"
}

// WeatherAt 走过程序列定位时刻当前的天气过程：同种子同结果，不入档。
// omen 传当年的年景，只在它那一季换配比（TS core/weather.weatherAt）。
func WeatherAt(mapSeed uint32, seconds float64, omen Omen) WeatherSpell {
	cal := CalendarAt(seconds)
	seasonIndex := -1
	for i, s := range SeasonOrder {
		if s == cal.Season {
			seasonIndex = i
		}
	}
	seasonStart := GameSecondsOf(cal.Year, cal.Season, 1, 0)
	seasonEnd := seasonStart + DaysPerSeason*DayGameSeconds
	weights := BaseWeights[cal.Season]
	if OmenSeasonOf(omen) == cal.Season {
		weights = OmenWeatherWeights[omen]
	}
	start := seasonStart
	for index := 0; ; index++ {
		rng := Mulberry32(MixSeed(mapSeed, SpellSalt, uint32(cal.Year), uint32(seasonIndex), uint32(index)))
		picked := pickWeather(weights, rng)
		// 开局那一拍固定晴天：新游戏从晴天起头，年景也不掀它（TS v0.4.16）
		weather := picked
		if cal.Year == 1 && cal.Season == "spring" && index == 0 {
			weather = "sunny"
		}
		span := (SpellDaysMin + rng()*(SpellDaysMax-SpellDaysMin)) * DayGameSeconds
		end := start + span
		if end > seasonEnd {
			end = seasonEnd
		}
		if seconds < end {
			return WeatherSpell{Weather: weather, Start: start, End: end}
		}
		start = end
	}
}
