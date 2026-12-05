package sim

// 植树（TS core/planting 1:1）：幼林多久长成、冬天怎么停、补种挑哪一格。
// 生长期 = 一年里除冬天之外的日子；两套计时（下一格 / 每格成熟）都只在这个时段里走。
// 只产出数据，不依赖 three / DOM。

import "math"

// PlantingIntervalSeconds 是每 5 个生长期日开一格新幼林。
const PlantingIntervalSeconds = PlantingIntervalGameDays * DayGameSeconds

// PlantingMatureSeconds 是这一格从种下到能砍要多少生长期秒：疏林 8 天、密林 12 天。
func PlantingMatureSeconds(cover TreeCover) float64 {
	days := float64(PlantingSparseGameDays)
	if cover == TreeDense {
		days = PlantingDenseGameDays
	}
	return days * DayGameSeconds
}

// plantingNextSeasonSwitch 是下一次换季的绝对游戏秒。
func plantingNextSeasonSwitch(seconds float64) float64 {
	const season = DaysPerSeason * DayGameSeconds
	return (math.Floor(seconds/season) + 1) * season
}

// GrowableSecondsBetween 是 from → to 里能生长的游戏秒：冬天那几段不算。
func GrowableSecondsBetween(from, to float64) float64 {
	if !(to > from) {
		return 0
	}
	cursor := from
	seconds := 0.0
	for cursor < to {
		end := math.Min(to, plantingNextSeasonSwitch(cursor))
		if !IsFrozenSeason(CalendarAt(cursor).Season) {
			seconds += end - cursor
		}
		cursor = end
	}
	return seconds
}

// PlantingWeightOf 是选格权重：地形概率 × 1/距离 —— 越近越常被选中，但不是固定最近那格。
func PlantingWeightOf(chance, distance float64) float64 {
	if distance > 0 {
		return math.Max(0, chance) / distance
	}
	return 0
}

// PickWeighted 按权重挑一格；roll 是 [0, 1) 的随机数，空表或权重全 0 交回 false。
func PickWeighted[T any](cells []T, weightOf func(T) float64, roll float64) (T, bool) {
	total := 0.0
	for _, cell := range cells {
		total += math.Max(0, weightOf(cell))
	}
	if !(total > 0) {
		var zero T
		return zero, false
	}
	cursor := roll * total
	for _, cell := range cells {
		weight := math.Max(0, weightOf(cell))
		if weight <= 0 {
			continue
		}
		if cursor < weight {
			return cell, true
		}
		cursor -= weight
	}
	return cells[len(cells)-1], true
}
