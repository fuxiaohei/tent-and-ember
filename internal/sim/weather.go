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
