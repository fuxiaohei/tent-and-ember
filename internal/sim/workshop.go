package sim

// 工坊打工具（TS core/workshop 1:1）：木头 + 金属换工具的纯规则。
// 节奏复用采集的计时口径（GatherPointsBetween），原料 / 产品各自封顶。

// WorkshopRecipe 是工坊配方：每件工具吃 2 木头 + 2 金属。
var WorkshopRecipe = ProcessRecipe{
	Output: "tools",
	Inputs: map[string]float64{"wood": 2, "metal": 2},
}

// WorkshopTiming 是加工节奏：与砖窑同速，工作时段 4.5 小时一件工具，其余 9 小时。
var WorkshopTiming = ProcessTiming{
	WorkHours:   WorkHoursOf("workshop"),
	WorkSeconds: WORKSHOP_PROCESS_GAME_SECONDS_WORK,
	IdleSeconds: WORKSHOP_PROCESS_GAME_SECONDS_IDLE,
}

// StepTool 结算一段加工：两种原料各够 2 就出工具，产品仓满就停。
func StepTool(work WorkshopWork, now, rate float64) WorkshopWork {
	if now == work.LastAt {
		return work
	}
	woodPer := WorkshopRecipe.Inputs["wood"]
	metalPer := WorkshopRecipe.Inputs["metal"]
	if work.RawWood < woodPer || work.RawMetal < metalPer || work.Stored >= GatherCapacity {
		work.LastAt = now
		return work
	}
	progress := work.Progress + GatherPointsBetween(WorkshopTiming, work.LastAt, now, rate)
	rawWood := work.RawWood
	rawMetal := work.RawMetal
	stored := work.Stored
	for progress >= 1 && rawWood >= woodPer && rawMetal >= metalPer && stored < GatherCapacity {
		progress -= 1
		rawWood -= woodPer
		rawMetal -= metalPer
		stored += 1
	}
	if rawWood < woodPer || rawMetal < metalPer || stored >= GatherCapacity {
		progress = 0
	}
	work.RawWood = rawWood
	work.RawMetal = rawMetal
	work.Stored = stored
	work.Progress = progress
	work.LastAt = now
	return work
}

// ToolFetchable 报告这一趟木 / 金属各自拿不拿得出一车。
type ToolFetchable struct{ Wood, Metal bool }

// PickToolFetchKind 是这一趟补哪种原料：先低存量、平手先木；都挑不出交回 false。
func PickToolFetchKind(work WorkshopWork, fetchable ToolFetchable) (string, bool) {
	pick := ""
	pickRaw := 0.0
	for _, kind := range []string{"wood", "metal"} {
		raw := work.RawWood
		can := fetchable.Wood
		if kind == "metal" {
			raw = work.RawMetal
			can = fetchable.Metal
		}
		if !can || raw >= SmokehouseFetchAt {
			continue
		}
		if pick == "" || raw < pickRaw {
			pick = kind
			pickRaw = raw
		}
	}
	return pick, pick != ""
}
