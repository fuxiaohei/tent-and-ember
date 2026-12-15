package sim

// 熏鱼坊加工（TS core/smokehouse 1:1）：鱼 + 木头换熏鱼的纯规则，世界侧只管调度与仓储收付。
// 节奏复用采集的计时口径（gatherPointsBetween），原料 / 产品各自封顶；
// 补料只回答「这一趟补哪种原料」，来源挑选在 delivery 的 pickStockSource，扣账在世界侧执行。

// SmokehouseRecipe 是熏鱼配方：每条吃 1 木 + 1 鱼。
var SmokehouseRecipe = ProcessRecipe{
	Output: "smoked-fish",
	Inputs: map[string]float64{"wood": 1, "fish": 1},
}

// SmokehouseTiming 是加工节奏：工作时段 3 小时一条熏鱼，其余 6 小时。
var SmokehouseTiming = ProcessTiming{
	WorkHours:   WorkHoursOf("smokehouse"),
	WorkSeconds: SmokehouseProcessGameSecondsWork,
	IdleSeconds: SmokehouseProcessGameSecondsIdle,
}

// StepSmoke 结算一段加工：两种原料各够 1 就出熏鱼（每条吃 1 鱼 + 1 木头），产品仓满就停；
// 停着的时间不补成产量，任一料断了 / 满仓时半条的进度不留。什么都没变就原样交回。
func StepSmoke(work SmokehouseWork, now, rate float64) SmokehouseWork {
	if now == work.LastAt {
		return work
	}
	if work.RawWood < 1 || work.RawFish < 1 || work.Stored >= GatherCapacity {
		work.LastAt = now
		return work
	}
	progress := work.Progress + GatherPointsBetween(SmokehouseTiming, work.LastAt, now, rate)
	rawWood := work.RawWood
	rawFish := work.RawFish
	stored := work.Stored
	for progress >= 1 && rawWood >= 1 && rawFish >= 1 && stored < GatherCapacity {
		progress -= 1
		rawWood -= 1
		rawFish -= 1
		stored += 1
	}
	if rawWood < 1 || rawFish < 1 || stored >= GatherCapacity {
		progress = 0
	}
	work.RawWood = rawWood
	work.RawFish = rawFish
	work.Stored = stored
	work.Progress = progress
	work.LastAt = now
	return work
}

// PickFetchKind 是这一趟补哪种原料：低于门槛且拿得出一车的里挑存量最低的，平手先木后鱼；
// 只搬得出手一种就搬它，一种都挑不出交回 false。
func PickFetchKind(work SmokehouseWork, fetchable struct{ Wood, Fish bool }) (string, bool) {
	pick := ""
	pickRaw := 0.0
	for _, kind := range [...]string{"wood", "fish"} {
		raw := work.RawWood
		available := fetchable.Wood
		if kind == "fish" {
			raw = work.RawFish
			available = fetchable.Fish
		}
		if !available || raw >= SmokehouseFetchAt {
			continue
		}
		if pick == "" || raw < pickRaw {
			pick = kind
			pickRaw = raw
		}
	}
	if pick == "" {
		return "", false
	}
	return pick, true
}
