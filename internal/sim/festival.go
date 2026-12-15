package sim

// festival.go（TS core/festival 1:1）：盛办的花费规则——口粮 / 柴火按人头，金币按人均费率折成整数。
// 费率在带内按「种子 + 年份」摇，同一年恒定、年年可以不同（同商队定价的口径）。

// FestivalCost 是一场盛办的三样花费。
type FestivalCost struct {
	Food  float64 `json:"food"`
	Wood  float64 `json:"wood"`
	Coins float64 `json:"coins"`
}

// FestivalCostOf 是这一年盛办的花费：people 是人头，金币费率按「种子 + 年份」摇。
func FestivalCostOf(people int, seed uint32, year int) FestivalCost {
	rate := FestivalCoinRateLow + HashUnit(MixSeed(seed, uint32(year)), FestivalCoinSalt)*
		(FestivalCoinRateHigh-FestivalCoinRateLow)
	return FestivalCost{
		Food:  float64(people) * FestivalFood,
		Wood:  float64(people) * FestivalFuel,
		Coins: jsRound(float64(people) * rate),
	}
}
