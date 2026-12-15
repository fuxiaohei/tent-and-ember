package sim

// efficiency.go（TS core/efficiency 1:1）：一座场子在岗工人的系数和 ÷ 满编——
// 对口 ×1.25 × 心情系数（缺省恒 1）。在岗 = ArriveAt <= now；没到岗的不计入，
// 全组在途 / 空岗都是 0（人到岗才开工）。每结算现算，补人 / 走人下一帧就换；
// 只产数据，不依赖 three / DOM。

import "math"

// WorkerFactor 每个工人的效率系数：对口 ×1.25 × 心情系数（TS workerFactor；
// moodRate 传 1 = 不计心情）。
func WorkerFactor(building PlaceableBuilding, v Villager, moodRate float64, homeBonus ...float64) float64 {
	factor := 1.0
	if TraitMatches(TraitOf(v.Seed), building) {
		factor = TraitMatchBonus
	}
	bonus := 1.0
	if len(homeBonus) > 0 {
		bonus = homeBonus[0]
	}
	return factor * moodRate * bonus
}

// MoodRateOf 心情系数：谷底 + 心情 ÷ 跨度，封顶天花板（0.5 ~ 1.25；TS moodRateOf）。
func MoodRateOf(mood float64) float64 {
	return math.Min(MoodRateFloor+mood/MoodRateSpan, MoodRateCeil)
}

// EfficiencyOf 一座场子的效率 = 在岗工人系数和 ÷ 满编（缺员减产：1 人干 2 人岗是半速）；
// 没人到岗交 0。moodRate 为 nil 时系数恒 1（TS 可选 moodRateOf）。
func EfficiencyOf(building PlaceableBuilding, workers []BuildWorker, villagers []Villager,
	now float64, moodRate func(Villager) float64, homeBonusOf ...func(Villager) float64) float64 {
	sum := 0.0
	count := 0
	for _, worker := range workers {
		if worker.ArriveAt > now {
			continue
		}
		for _, v := range villagers {
			if v.ID != worker.ID {
				continue
			}
			rate := 1.0
			if moodRate != nil {
				rate = moodRate(v)
			}
			homeBonus := 1.0
			if len(homeBonusOf) > 0 && homeBonusOf[0] != nil {
				homeBonus = homeBonusOf[0](v)
			}
			sum += WorkerFactor(building, v, rate, homeBonus)
			count++
			break
		}
	}
	if count == 0 {
		return 0
	}
	return sum / float64(JobSlotsOf(building))
}

// SiteEfficiencyOf 一座场子在岗工人的效率系数（TS 各生产系统 efficiencyOf 的固定形态）：
// 对口 ×1.25 × 心情系数。⑩ 语料换代时接进生产调用点；接线前调用点恒 1（守 c77e189 行为）。
func SiteEfficiencyOf(building PlaceableBuilding, workers []BuildWorker, villagers []Villager, now float64) float64 {
	return EfficiencyOf(building, workers, villagers, now, func(v Villager) float64 {
		return MoodRateOf(v.Mood)
	})
}

// MachineryRateOf 是机械科技的生产倍率：已买 machinery 是 1.1，没买是 1（TS machineryRateOf）。
func MachineryRateOf(owned []string) float64 {
	if containsString(owned, "machinery") {
		return MachineryProductionMultiplier
	}
	return 1
}

// SiteEfficiencyOfWithTech 是带机械科技与（可选）住址工具架加成的生产效率（v0.4.8）。
func SiteEfficiencyOfWithTech(owned []string, building PlaceableBuilding, workers []BuildWorker, villagers []Villager, now float64, homeBonusOf ...func(Villager) float64) float64 {
	return EfficiencyOf(building, workers, villagers, now, func(v Villager) float64 {
		return MoodRateOf(v.Mood)
	}, homeBonusOf...) * MachineryRateOf(owned)
}
