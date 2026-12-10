package sim

import "math"

// 游戏时间（TS core/gameTime 1:1）：现实秒 ↔ 游戏秒换算，日历与 10 分钟整点时钟读数。
// 流速 / 一天多长 / 一季几天 / 开局钟点的数值在 balance.go。

// ClockStepSeconds 是时钟展示步长：10 分钟。
const ClockStepSeconds = 10 * 60

// GameSpeed 是倍率：0 = 暂停，1× / 2× / 4×。
type GameSpeed = int

// DefaultSpeed 是缺省倍率。
const DefaultSpeed = 1

// GameSpeeds 是界面上可选的速度档（暂停按钮单独一颗）。
var GameSpeeds = []int{1, 2, 4}

// GameClock 是时钟读数：0–23 时、0–50 分（10 分钟整点，分钟恒为 0/10/…/50）。
type GameClock struct {
	Hours   int `json:"hours"`
	Minutes int `json:"minutes"`
}

// GameCalendar 是日历读数：哪一季 / 这一季第几天 / 第几年。
type GameCalendar struct {
	Season string `json:"season"` // SeasonKind
	Day    int    `json:"day"`    // 这一季的第几天，1 起
	Year   int    `json:"year"`   // 第几年，1 起
}

// AdvanceGameSeconds 按倍率把游戏时间推进一段现实时长；暂停或非法时长原样返回。
func AdvanceGameSeconds(totalGameSeconds, realSeconds float64, speed int) float64 {
	if math.IsNaN(realSeconds) || math.IsInf(realSeconds, 0) || realSeconds <= 0 || speed == 0 {
		return totalGameSeconds
	}
	return totalGameSeconds + realSeconds*GameSecondsPerRealSecond*float64(speed)
}

// CalendarAt 是游戏总秒数 → 日历读数：5 天一季、四季一年；非法值按开局读（春季 D1 / Y1）。
func CalendarAt(totalGameSeconds float64) GameCalendar {
	seconds := 0.0
	if !math.IsNaN(totalGameSeconds) && !math.IsInf(totalGameSeconds, 0) && totalGameSeconds > 0 {
		seconds = totalGameSeconds
	}
	dayIndex := math.Floor(seconds / DayGameSeconds)
	seasonIndex := int(math.Floor(dayIndex/DaysPerSeason)) % len(SeasonOrder)
	yearDays := float64(DaysPerSeason * len(SeasonOrder))
	return GameCalendar{
		Season: SeasonOrder[seasonIndex],
		Day:    int(math.Mod(dayIndex, DaysPerSeason)) + 1,
		Year:   int(math.Floor(dayIndex/yearDays)) + 1,
	}
}

// WinterDaysLeftAt 是从今天算起冬天还剩几天（含今天）：不在冬天按整整一冬。
func WinterDaysLeftAt(totalGameSeconds float64) int {
	calendar := CalendarAt(totalGameSeconds)
	if !IsFrozenSeason(calendar.Season) {
		return DaysPerSeason
	}
	return DaysPerSeason - calendar.Day + 1
}

// ClockAt 是游戏总秒数 → 当天的时钟读数（向下取到 10 分钟），跨天自动回绕。
func ClockAt(totalGameSeconds float64) GameClock {
	seconds := 0.0
	if !math.IsNaN(totalGameSeconds) && !math.IsInf(totalGameSeconds, 0) {
		seconds = totalGameSeconds
	}
	secondsOfDay := math.Mod(math.Mod(seconds, DayGameSeconds)+DayGameSeconds, DayGameSeconds)
	clockSeconds := math.Floor(secondsOfDay/ClockStepSeconds) * ClockStepSeconds
	return GameClock{
		Hours:   int(math.Floor(clockSeconds / 3600)),
		Minutes: int(math.Mod(clockSeconds, 3600) / 60),
	}
}

// IsWorkHour 是 `hours` 这一整点在不在工作时段里（区间左闭右开；start > end 跨零点）。
func IsWorkHour(hours int, workHours WorkHours) bool {
	start, end := workHours.Start, workHours.End
	if start == end {
		return false
	}
	if start < end {
		return hours >= start && hours < end
	}
	return hours >= start || hours < end
}

// WorkSecondsBetween 是 `from → to` 里落在工作时段内的游戏秒数：跨零点、跨天都按每天那几段累加。
func WorkSecondsBetween(from, to float64, workHours WorkHours) float64 {
	if !(to > from) {
		return 0
	}
	start, end := workHours.Start, workHours.End
	if start == end {
		return 0
	}
	var spans [][2]float64
	if start < end {
		spans = [][2]float64{{float64(start) * 3600, float64(end) * 3600}}
	} else {
		spans = [][2]float64{{float64(start) * 3600, DayGameSeconds}, {0, float64(end) * 3600}}
	}
	seconds := 0.0
	firstDay := math.Floor(from / DayGameSeconds)
	lastDay := math.Floor(to / DayGameSeconds)
	for day := firstDay; day <= lastDay; day++ {
		base := day * DayGameSeconds
		for _, span := range spans {
			begin := math.Max(from, base+span[0])
			finish := math.Min(to, base+span[1])
			if finish > begin {
				seconds += finish - begin
			}
		}
	}
	return seconds
}

// —— 节庆时刻（v0.4.0，TS core/gameTime 的 festival 系）——

// FestivalID 是节庆 id：一年一节，夏 / 秋两个（TS FestivalId）。
type FestivalID = string

// 两个节日名：夏湖祭 / 秋丰收市。
const (
	FestivalLake    FestivalID = "lake"
	FestivalHarvest FestivalID = "harvest"
)

// FestivalSeasonSalt 是节在哪一季的推导盐：按种子 + 年份，同一年永远同一季。
const FestivalSeasonSalt = 3167

// FestivalSeasonOfYear 这一年的节在哪一季：夏 / 秋按种子 + 年份推导。
func FestivalSeasonOfYear(year int, seed uint32) SeasonKind {
	if HashUnit(seed, FestivalSeasonSalt+uint32(year)) < 0.5 {
		return "summer"
	}
	return "autumn"
}

// FestivalOf 节日名：夏湖祭 / 秋丰收市（TS festivalOf）。
func FestivalOf(year int, seed uint32) FestivalID {
	if FestivalSeasonOfYear(year, seed) == "summer" {
		return FestivalLake
	}
	return FestivalHarvest
}

// FestivalAt 开席时刻：那一年节庆 D4 18:00 的游戏秒（TS festivalAt）。
func FestivalAt(year int, seed uint32) float64 {
	return GameSecondsOf(year, FestivalSeasonOfYear(year, seed), FestivalDay, FestivalHour)
}

// FestivalDeadlineAt 确认截止：D3 24:00（开席前 FestivalHour 小时）的游戏秒。
func FestivalDeadlineAt(year int, seed uint32) float64 {
	return FestivalAt(year, seed) - FestivalHour*3600
}

// NextFestivalAt 当前或下一个节的开席时刻：今天是节就返回今天这一场（TS nextFestivalAt）。
func NextFestivalAt(seconds float64, seed uint32) float64 {
	cal := CalendarAt(seconds)
	at := FestivalAt(cal.Year, seed)
	if seconds < at+float64(DayGameSeconds) {
		return at
	}
	return FestivalAt(cal.Year+1, seed)
}

// MarketRateAt 赶集加价：节日当天（夏 / 秋摇定那一季的第 FestivalDay 天）卖价
// ×FestivalMarketRate；其余时候 1（TS gameTime 的 marketRateAt）。
func MarketRateAt(seconds float64, seed uint32) float64 {
	cal := CalendarAt(seconds)
	if cal.Day == FestivalDay && cal.Season == FestivalSeasonOfYear(cal.Year, seed) {
		return FestivalMarketRate
	}
	return 1
}
