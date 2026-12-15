package sim

// trend.go（TS core/trend 1:1）：资源趋势——按「生产速率 − 消费速率」的净速率判方向，
// 不看仓储搬运。速率按评估时刻的游戏小时算：采集与加工跟昼夜两档节奏走，渔场与种植园冬季停；
// 消耗是口粮 / 柴火 / 维护的常态项，建造、买科技、商队这些一次性事件流不进来；
// coin 只有税收摊进来，用单独的小死区。

import "math"

const hourSeconds = 3600

// TrendSlotAt 是评估时刻的整半点量化：速率参数按所在半点取（每小时 30 分，和整点的扣粮错开）；
// 翻向是大体的，不卡换季 / 黄昏的瞬间。
func TrendSlotAt(now float64) float64 {
	return math.Floor((now-float64(hourSeconds)/2)/float64(hourSeconds))*float64(hourSeconds) + float64(hourSeconds)/2
}

// GatherRateFact 是一座采集场的速率事实：Efficiency 是效率 × 机械倍率。
type GatherRateFact struct {
	Resource   string
	Timing     ProcessTiming
	Efficiency float64
	// Ready 是有活可干：有采集目标、场里不满仓。
	Ready bool
}

// ProcessRateFact 是一座加工坊的速率事实。
type ProcessRateFact struct {
	Recipe     ProcessRecipe
	Timing     ProcessTiming
	Efficiency float64
	// Ready 是能开工：原料各够一件、产品不满仓。
	Ready bool
}

// FarmRateFact 是一座种植园的速率事实。
type FarmRateFact struct {
	Crop       string
	Efficiency float64
	// Ready 是有熟田可采、场里不满仓。
	Ready bool
}

// TrendFacts 是算净速率要的全部事实：时刻按游戏小时给。
type TrendFacts struct {
	// Hours 是评估时刻的当天小时数。
	Hours     int
	Winter    bool
	People    int
	Buildings int
	Age       int
	FuelRate  float64
	// Stock 是全城仓储合计：口粮拆分权重与「存量归 0 停计」的门。
	Stock       ResourceStock
	MealChoices []MealKind
	Gather      []GatherRateFact
	Process     []ProcessRateFact
	Farms       []FarmRateFact
}

// ResourceRates 是每种资源的净速率（点/游戏小时），形状复用存量表。
func ResourceRates(facts TrendFacts) ResourceStock {
	rates := EmptyResources
	add := func(kind string, amount float64) {
		if amount != 0 {
			rates = rates.With(kind, rates.At(kind)+amount)
		}
	}

	for _, site := range facts.Gather {
		if !site.Ready || (site.Timing.PausesWhenFrozen && facts.Winter) {
			continue
		}
		add(site.Resource, GatherRateAt(site.Timing, facts.Hours)*float64(hourSeconds)*site.Efficiency)
	}
	for _, shop := range facts.Process {
		if !shop.Ready {
			continue
		}
		output := GatherRateAt(shop.Timing, facts.Hours) * float64(hourSeconds) * shop.Efficiency
		add(shop.Recipe.Output, output)
		for _, kind := range ResourceKinds {
			amount := shop.Recipe.Inputs[kind]
			if amount > 0 {
				add(kind, -output*amount)
			}
		}
	}
	for _, farm := range facts.Farms {
		if !farm.Ready || facts.Winter {
			continue
		}
		if !IsWorkHour(facts.Hours, WorkHoursOf("plantation")) {
			continue
		}
		spec, ok := CropSpecs[farm.Crop]
		if !ok {
			spec = BerrySpec
		}
		add("food", spec.HarvestPerHour*farm.Efficiency)
	}

	// 口粮：按勾选口粮的存量加权拆到各货（权重同 PickMealKind）；某货存量 0 就不担份额
	mealSeconds := float64(VillagerMealGameSeconds)
	if facts.Winter {
		mealSeconds = float64(VillagerWinterMealGameSeconds)
	}
	mealShare := (float64(hourSeconds) / mealSeconds) * float64(facts.People)
	mealWeight := 0.0
	for _, kind := range facts.MealChoices {
		mealWeight += facts.Stock.At(kind) * MealValue[kind]
	}
	if mealWeight > 0 {
		for _, kind := range facts.MealChoices {
			add(kind, -(mealShare*facts.Stock.At(kind))/mealWeight)
		}
	}

	// 冬季柴火：每人 8 小时 1 点 × 年景倍率
	if facts.Winter && facts.Stock.At("wood") > 0 {
		add("wood", -((float64(hourSeconds) / float64(VillagerFuelGameSeconds)) * float64(facts.People) * facts.FuelRate))
	}

	// 建筑维护：每座每天 1 木、AGE2 起每两座向上取整 1 石，摊到小时
	upkeep := UpkeepCostOf(facts.Buildings, facts.Age)
	upkeepShare := float64(hourSeconds) / float64(DayGameSeconds)
	if facts.Stock.At("wood") > 0 {
		add("wood", -upkeep.Wood*upkeepShare)
	}
	if facts.Stock.At("stone") > 0 {
		add("stone", -upkeep.Stone*upkeepShare)
	}

	// coin：税收摊到 24 小时，唯一常态增长
	add("coin", (float64(TaxCoinsOf(facts.People))/float64(DayGameSeconds))*float64(hourSeconds))

	return rates
}

// ResourceTrends 是净速率 → 全部资源的趋势方向；coin 用单独的小死区。
func ResourceTrends(facts TrendFacts) TrendStates {
	rates := ResourceRates(facts)
	trends := FlatTrends
	for _, kind := range ResourceKinds {
		deadband := TREND_RATE_DEADBAND
		if kind == "coin" {
			deadband = COIN_TREND_DEADBAND
		}
		trends = trends.With(kind, TrendFromRate(rates.At(kind), deadband))
	}
	return trends
}
