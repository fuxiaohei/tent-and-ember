package sim

import (
	"math"
	"testing"
)

// TestWeatherAtGolden 钉 TS core/weather.weatherAt 的输出（esbuild 打包跑；v0.4.16：第 1 年春第一拍恒晴）
// TS 生成，seed × 年景 × 六个时刻）。weatherAt 是表现层纯函数、不入档，黄金值
// 就是它的对拍语料。
func TestWeatherAtGolden(t *testing.T) {
	cases := []struct {
		seed    uint32
		seconds float64
		omen    Omen
		weather Weather
		start   float64
		end     float64
	}{
		{7777, 0, "cold-spring", "sunny", 0, 140525.66238418221},
		{7777, 194400, "cold-spring", "rain", 140525.66238418221, 243575.80238878727},
		{7777, 561600, "cold-spring", "sunny", 495893.0963896215, 633017.3910431564},
		{7777, 3023939.88, "cold-spring", "cloudy", 2909774.6186189353, 3024000},
		{7777, 5025600, "cold-spring", "sunny", 4962750.057293102, 5094120.208534598},
		{7777, 8208000, "cold-spring", "snow", 8208000, 8288955.200615153},
		{7777, 0, "fish-boom", "sunny", 0, 140525.66238418221},
		{7777, 194400, "fish-boom", "cloudy", 140525.66238418221, 243575.80238878727},
		{7777, 561600, "fish-boom", "cloudy", 495893.0963896215, 633017.3910431564},
		{7777, 3023939.88, "fish-boom", "cloudy", 2909774.6186189353, 3024000},
		{7777, 5025600, "fish-boom", "sunny", 4962750.057293102, 5094120.208534598},
		{7777, 8208000, "fish-boom", "snow", 8208000, 8288955.200615153},
		{7777, 0, "fish-famine", "sunny", 0, 140525.66238418221},
		{7777, 194400, "fish-famine", "cloudy", 140525.66238418221, 243575.80238878727},
		{7777, 561600, "fish-famine", "sunny", 495893.0963896215, 633017.3910431564},
		{7777, 3023939.88, "fish-famine", "cloudy", 2909774.6186189353, 3024000},
		{7777, 5025600, "fish-famine", "sunny", 4962750.057293102, 5094120.208534598},
		{7777, 8208000, "fish-famine", "snow", 8208000, 8288955.200615153},
		{7777, 0, "autumn-rain", "sunny", 0, 140525.66238418221},
		{7777, 194400, "autumn-rain", "cloudy", 140525.66238418221, 243575.80238878727},
		{7777, 561600, "autumn-rain", "sunny", 495893.0963896215, 633017.3910431564},
		{7777, 3023939.88, "autumn-rain", "rain", 2909774.6186189353, 3024000},
		{7777, 5025600, "autumn-rain", "sunny", 4962750.057293102, 5094120.208534598},
		{7777, 8208000, "autumn-rain", "snow", 8208000, 8288955.200615153},
		{7777, 0, "warm-winter", "sunny", 0, 140525.66238418221},
		{7777, 194400, "warm-winter", "cloudy", 140525.66238418221, 243575.80238878727},
		{7777, 561600, "warm-winter", "sunny", 495893.0963896215, 633017.3910431564},
		{7777, 3023939.88, "warm-winter", "cloudy", 2909774.6186189353, 3024000},
		{7777, 5025600, "warm-winter", "sunny", 4962750.057293102, 5094120.208534598},
		{7777, 8208000, "warm-winter", "cloudy", 8208000, 8288955.200615153},
		{7777, 0, "harsh-winter", "sunny", 0, 140525.66238418221},
		{7777, 194400, "harsh-winter", "cloudy", 140525.66238418221, 243575.80238878727},
		{7777, 561600, "harsh-winter", "sunny", 495893.0963896215, 633017.3910431564},
		{7777, 3023939.88, "harsh-winter", "cloudy", 2909774.6186189353, 3024000},
		{7777, 5025600, "harsh-winter", "sunny", 4962750.057293102, 5094120.208534598},
		{7777, 8208000, "harsh-winter", "snow", 8208000, 8288955.200615153},
		{42, 0, "cold-spring", "sunny", 0, 171137.5258550048},
		{42, 194400, "cold-spring", "cloudy", 171137.5258550048, 245838.1203532219},
		{42, 561600, "cold-spring", "sunny", 432000, 588422.6789038628},
		{42, 3023939.88, "cold-spring", "rain", 3009385.1655118167, 3024000},
		{42, 5025600, "cold-spring", "cloudy", 5019297.995534912, 5172644.5300497115},
		{42, 8208000, "cold-spring", "snow", 8208000, 8345216.366000846},
		{42, 0, "fish-boom", "sunny", 0, 171137.5258550048},
		{42, 194400, "fish-boom", "sunny", 171137.5258550048, 245838.1203532219},
		{42, 561600, "fish-boom", "sunny", 432000, 588422.6789038628},
		{42, 3023939.88, "fish-boom", "rain", 3009385.1655118167, 3024000},
		{42, 5025600, "fish-boom", "cloudy", 5019297.995534912, 5172644.5300497115},
		{42, 8208000, "fish-boom", "snow", 8208000, 8345216.366000846},
		{42, 0, "fish-famine", "sunny", 0, 171137.5258550048},
		{42, 194400, "fish-famine", "sunny", 171137.5258550048, 245838.1203532219},
		{42, 561600, "fish-famine", "sunny", 432000, 588422.6789038628},
		{42, 3023939.88, "fish-famine", "rain", 3009385.1655118167, 3024000},
		{42, 5025600, "fish-famine", "cloudy", 5019297.995534912, 5172644.5300497115},
		{42, 8208000, "fish-famine", "snow", 8208000, 8345216.366000846},
		{42, 0, "autumn-rain", "sunny", 0, 171137.5258550048},
		{42, 194400, "autumn-rain", "sunny", 171137.5258550048, 245838.1203532219},
		{42, 561600, "autumn-rain", "sunny", 432000, 588422.6789038628},
		{42, 3023939.88, "autumn-rain", "rain", 3009385.1655118167, 3024000},
		{42, 5025600, "autumn-rain", "cloudy", 5019297.995534912, 5172644.5300497115},
		{42, 8208000, "autumn-rain", "snow", 8208000, 8345216.366000846},
		{42, 0, "warm-winter", "sunny", 0, 171137.5258550048},
		{42, 194400, "warm-winter", "sunny", 171137.5258550048, 245838.1203532219},
		{42, 561600, "warm-winter", "sunny", 432000, 588422.6789038628},
		{42, 3023939.88, "warm-winter", "rain", 3009385.1655118167, 3024000},
		{42, 5025600, "warm-winter", "sunny", 5019297.995534912, 5172644.5300497115},
		{42, 8208000, "warm-winter", "cloudy", 8208000, 8345216.366000846},
		{42, 0, "harsh-winter", "sunny", 0, 171137.5258550048},
		{42, 194400, "harsh-winter", "sunny", 171137.5258550048, 245838.1203532219},
		{42, 561600, "harsh-winter", "sunny", 432000, 588422.6789038628},
		{42, 3023939.88, "harsh-winter", "rain", 3009385.1655118167, 3024000},
		{42, 5025600, "harsh-winter", "snow", 5019297.995534912, 5172644.5300497115},
		{42, 8208000, "harsh-winter", "snow", 8208000, 8345216.366000846},
		{1, 0, "cold-spring", "sunny", 0, 86724.83042478561},
		{1, 194400, "cold-spring", "rain", 86724.83042478561, 249949.12497103214},
		{1, 561600, "cold-spring", "cloudy", 432000, 592112.727778405},
		{1, 3023939.88, "cold-spring", "sunny", 3003003.03039439, 3024000},
		{1, 5025600, "cold-spring", "sunny", 5012279.717106745, 5120383.555740863},
		{1, 8208000, "cold-spring", "cloudy", 8208000, 8336162.4577168375},
		{1, 0, "fish-boom", "sunny", 0, 86724.83042478561},
		{1, 194400, "fish-boom", "cloudy", 86724.83042478561, 249949.12497103214},
		{1, 561600, "fish-boom", "cloudy", 432000, 592112.727778405},
		{1, 3023939.88, "fish-boom", "sunny", 3003003.03039439, 3024000},
		{1, 5025600, "fish-boom", "sunny", 5012279.717106745, 5120383.555740863},
		{1, 8208000, "fish-boom", "cloudy", 8208000, 8336162.4577168375},
		{1, 0, "fish-famine", "sunny", 0, 86724.83042478561},
		{1, 194400, "fish-famine", "cloudy", 86724.83042478561, 249949.12497103214},
		{1, 561600, "fish-famine", "sunny", 432000, 592112.727778405},
		{1, 3023939.88, "fish-famine", "sunny", 3003003.03039439, 3024000},
		{1, 5025600, "fish-famine", "sunny", 5012279.717106745, 5120383.555740863},
		{1, 8208000, "fish-famine", "cloudy", 8208000, 8336162.4577168375},
		{1, 0, "autumn-rain", "sunny", 0, 86724.83042478561},
		{1, 194400, "autumn-rain", "cloudy", 86724.83042478561, 249949.12497103214},
		{1, 561600, "autumn-rain", "cloudy", 432000, 592112.727778405},
		{1, 3023939.88, "autumn-rain", "sunny", 3003003.03039439, 3024000},
		{1, 5025600, "autumn-rain", "sunny", 5012279.717106745, 5120383.555740863},
		{1, 8208000, "autumn-rain", "cloudy", 8208000, 8336162.4577168375},
		{1, 0, "warm-winter", "sunny", 0, 86724.83042478561},
		{1, 194400, "warm-winter", "cloudy", 86724.83042478561, 249949.12497103214},
		{1, 561600, "warm-winter", "cloudy", 432000, 592112.727778405},
		{1, 3023939.88, "warm-winter", "sunny", 3003003.03039439, 3024000},
		{1, 5025600, "warm-winter", "sunny", 5012279.717106745, 5120383.555740863},
		{1, 8208000, "warm-winter", "cloudy", 8208000, 8336162.4577168375},
		{1, 0, "harsh-winter", "sunny", 0, 86724.83042478561},
		{1, 194400, "harsh-winter", "cloudy", 86724.83042478561, 249949.12497103214},
		{1, 561600, "harsh-winter", "cloudy", 432000, 592112.727778405},
		{1, 3023939.88, "harsh-winter", "sunny", 3003003.03039439, 3024000},
		{1, 5025600, "harsh-winter", "cloudy", 5012279.717106745, 5120383.555740863},
		{1, 8208000, "harsh-winter", "snow", 8208000, 8336162.4577168375},
		{999999, 0, "cold-spring", "sunny", 0, 90964.57305885851},
		{999999, 194400, "cold-spring", "cloudy", 157734.49216671288, 233908.66388641298},
		{999999, 561600, "cold-spring", "sunny", 496505.40640577674, 591397.137735039},
		{999999, 3023939.88, "cold-spring", "cloudy", 2987203.640844673, 3024000},
		{999999, 5025600, "cold-spring", "sunny", 5002396.304450557, 5154588.448244333},
		{999999, 8208000, "cold-spring", "cloudy", 8208000, 8312779.055672139},
		{999999, 0, "fish-boom", "sunny", 0, 90964.57305885851},
		{999999, 194400, "fish-boom", "sunny", 157734.49216671288, 233908.66388641298},
		{999999, 561600, "fish-boom", "sunny", 496505.40640577674, 591397.137735039},
		{999999, 3023939.88, "fish-boom", "cloudy", 2987203.640844673, 3024000},
		{999999, 5025600, "fish-boom", "sunny", 5002396.304450557, 5154588.448244333},
		{999999, 8208000, "fish-boom", "cloudy", 8208000, 8312779.055672139},
		{999999, 0, "fish-famine", "sunny", 0, 90964.57305885851},
		{999999, 194400, "fish-famine", "sunny", 157734.49216671288, 233908.66388641298},
		{999999, 561600, "fish-famine", "sunny", 496505.40640577674, 591397.137735039},
		{999999, 3023939.88, "fish-famine", "cloudy", 2987203.640844673, 3024000},
		{999999, 5025600, "fish-famine", "sunny", 5002396.304450557, 5154588.448244333},
		{999999, 8208000, "fish-famine", "cloudy", 8208000, 8312779.055672139},
		{999999, 0, "autumn-rain", "sunny", 0, 90964.57305885851},
		{999999, 194400, "autumn-rain", "sunny", 157734.49216671288, 233908.66388641298},
		{999999, 561600, "autumn-rain", "sunny", 496505.40640577674, 591397.137735039},
		{999999, 3023939.88, "autumn-rain", "rain", 2987203.640844673, 3024000},
		{999999, 5025600, "autumn-rain", "sunny", 5002396.304450557, 5154588.448244333},
		{999999, 8208000, "autumn-rain", "cloudy", 8208000, 8312779.055672139},
		{999999, 0, "warm-winter", "sunny", 0, 90964.57305885851},
		{999999, 194400, "warm-winter", "sunny", 157734.49216671288, 233908.66388641298},
		{999999, 561600, "warm-winter", "sunny", 496505.40640577674, 591397.137735039},
		{999999, 3023939.88, "warm-winter", "cloudy", 2987203.640844673, 3024000},
		{999999, 5025600, "warm-winter", "sunny", 5002396.304450557, 5154588.448244333},
		{999999, 8208000, "warm-winter", "sunny", 8208000, 8312779.055672139},
		{999999, 0, "harsh-winter", "sunny", 0, 90964.57305885851},
		{999999, 194400, "harsh-winter", "sunny", 157734.49216671288, 233908.66388641298},
		{999999, 561600, "harsh-winter", "sunny", 496505.40640577674, 591397.137735039},
		{999999, 3023939.88, "harsh-winter", "cloudy", 2987203.640844673, 3024000},
		{999999, 5025600, "harsh-winter", "sunny", 5002396.304450557, 5154588.448244333},
		{999999, 8208000, "harsh-winter", "snow", 8208000, 8312779.055672139},
	}
	for _, c := range cases {
		got := WeatherAt(c.seed, c.seconds, c.omen)
		if got.Weather != c.weather ||
			math.Abs(got.Start-c.start) > 1e-6 || math.Abs(got.End-c.end) > 1e-6 {
			t.Errorf("WeatherAt(%d, %v, %s) = {%s %v %v}，want {%s %v %v}",
				c.seed, c.seconds, c.omen, got.Weather, got.Start, got.End,
				c.weather, c.start, c.end)
		}
	}
}

// TestWeatherSpellShape 是过程的结构性质：段与段首尾相接、不出季界、时长在 0.5~2 天带里。
func TestWeatherSpellShape(t *testing.T) {
	for _, seed := range []uint32{1, 42, 7777, 999999} {
		for _, season := range SeasonOrder {
			seasonStart := GameSecondsOf(2, season, 1, 0)
			seasonEnd := seasonStart + DaysPerSeason*DayGameSeconds
			omen := OmenOf(seed, 2)
			prevEnd := seasonStart
			lastStart := -1.0
			for s := seasonStart; s < seasonEnd; s += 3600 {
				sp := WeatherAt(seed, s, omen)
				if sp.Start != lastStart {
					// 换段了：新段首必须接上一段尾
					if sp.Start != prevEnd {
						t.Fatalf("seed=%d season=%s t=%v：段起点 %v ≠ 上一段终点 %v", seed, season, s, sp.Start, prevEnd)
					}
					if sp.End <= sp.Start || sp.End > seasonEnd {
						t.Fatalf("seed=%d season=%s：段 [%v,%v) 越界（季 [%v,%v)）", seed, season, sp.Start, sp.End, seasonStart, seasonEnd)
					}
					span := sp.End - sp.Start
					// 收季的尾巴会被季界截短（TS Math.min 同款），不算越带
					if (span < SpellDaysMin*DayGameSeconds-1e-9 && sp.End != seasonEnd) || span > SpellDaysMax*DayGameSeconds+1e-9 {
						t.Fatalf("seed=%d season=%s：段长 %v 不在带内", seed, season, span)
					}
					lastStart = sp.Start
					prevEnd = sp.End
				}
			}
		}
	}
}

// TestWeatherNoRainInWinter 钉硬常识：冬天不下雨（雨全并成雪）——
// 冬季两种年景的配比 rain 都是 0，随便哪条年景都不该出雨。
func TestWeatherNoRainInWinter(t *testing.T) {
	for _, seed := range []uint32{1, 42, 7777, 999999, 31337} {
		winterStart := GameSecondsOf(3, "winter", 1, 0)
		winterEnd := winterStart + DaysPerSeason*DayGameSeconds
		omen := OmenOf(seed, 3)
		for s := winterStart; s < winterEnd; s += 600 {
			if sp := WeatherAt(seed, s, omen); sp.Weather == "rain" {
				t.Fatalf("seed=%d omen=%s t=%v：冬天出现了雨", seed, omen, s)
			}
		}
	}
}

// TestWeatherFirstSpellSunny 镜像 TS「开局那一拍固定晴天」（v0.4.16）：
// 任何种子 / 年景，1 年春第一个过程都是晴天。
func TestWeatherFirstSpellSunny(t *testing.T) {
	start := GameSecondsOf(1, "spring", 1, 0)
	for seed := uint32(1); seed <= 12; seed++ {
		for _, omen := range []Omen{"cold-spring", "harsh-winter", "autumn-rain"} {
			if got := WeatherAt(seed, start, omen); got.Weather != "sunny" {
				t.Errorf("WeatherAt(%d, 春起点, %s) = %s，want sunny", seed, omen, got.Weather)
			}
		}
	}
}
