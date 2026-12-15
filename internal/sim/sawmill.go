package sim

// 锯木厂加工（TS core/sawmill 1:1）：木头换木板的纯规则，世界侧只管调度与仓储收付。
// 节奏复用采集的计时口径（gatherPointsBetween），原料 / 产品各自封顶；
// 补料来源在 delivery 的 pickStockSource，扣账在世界侧执行。

// SawmillRecipe 是锯木配方：每块板吃 2 木。
var SawmillRecipe = ProcessRecipe{
	Output: "plank",
	Inputs: map[string]float64{"wood": 2},
}

// SawmillTiming 是加工节奏：工作时段 3 小时一块板，其余 6 小时。
var SawmillTiming = ProcessTiming{
	WorkHours:   WorkHoursOf("sawmill"),
	WorkSeconds: SawmillProcessGameSecondsWork,
	IdleSeconds: SawmillProcessGameSecondsIdle,
}

// StepTimber 结算一段加工：原料够就出板（每块吃 2 木），产品仓满就停；
// 停着的时间不补成产量，料断了 / 满仓时半块板的进度不留。什么都没变就原样交回。
func StepTimber(work SawmillWork, now, rate float64) SawmillWork {
	if now == work.LastAt {
		return work
	}
	if work.Raw < 2 || work.Stored >= GatherCapacity {
		work.LastAt = now
		return work
	}
	progress := work.Progress + GatherPointsBetween(SawmillTiming, work.LastAt, now, rate)
	raw := work.Raw
	stored := work.Stored
	for progress >= 1 && raw >= 2 && stored < GatherCapacity {
		progress -= 1
		raw -= 2
		stored += 1
	}
	if raw < 2 || stored >= GatherCapacity {
		progress = 0
	}
	work.Raw = raw
	work.Stored = stored
	work.Progress = progress
	work.LastAt = now
	return work
}
