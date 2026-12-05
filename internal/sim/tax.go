package sim

import "math"

// 税收（TS core/tax 1:1）：Taxation 买下后每天 12:00 按人口结算 —— 每 5 人 2 金币，余数不收。
// 只产出数据，不碰仓储；金币入营地由世界层的 tax 系统做。

// TaxCoinsOf 把人口按每 5 人一组折成当天税收：24 人算 20 人，8 金币。
func TaxCoinsOf(people int) int {
	groups := math.Floor(math.Max(0, float64(people)) / TaxPeoplePerGroup)
	return int(groups) * TaxCoinsPerGroup
}

// TaxGateAt 是 `now` 之前（含）最近的一个 12:00：买科技时当起点，结算时当到今天为止的边界。
func TaxGateAt(now float64) float64 {
	day := math.Floor(now/DayGameSeconds) * DayGameSeconds
	gate := day + TaxSettleHour*3600
	if now >= gate {
		return gate
	}
	return gate - DayGameSeconds
}
