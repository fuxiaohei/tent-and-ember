package sim

// 砖窑烧砖（TS core/brickKiln 1:1）：木头 + 黏土换砖的纯规则。
// 节奏复用采集的计时口径（GatherPointsBetween），原料 / 产品各自封顶。

// BrickKilnRecipe 是砖窑配方：每块砖吃 2 木头 + 2 黏土。
var BrickKilnRecipe = ProcessRecipe{
	Output: "brick",
	Inputs: map[string]float64{"wood": 2, "clay": 2},
}

// BrickKilnTiming 是加工节奏：工作时段 4.5 小时一块砖，其余 9 小时。
var BrickKilnTiming = ProcessTiming{
	WorkHours:   WorkHoursOf("brick-kiln"),
	WorkSeconds: BRICK_KILN_PROCESS_GAME_SECONDS_WORK,
	IdleSeconds: BRICK_KILN_PROCESS_GAME_SECONDS_IDLE,
}

// StepBrick 结算一段加工：两种原料各够 2 就出砖，产品仓满就停。
// 停着的时间不补成产量，任一料断了 / 满仓时半块的进度不留；什么都没变就原样交回。
func StepBrick(work BrickKilnWork, now, rate float64) BrickKilnWork {
	if now == work.LastAt {
		return work
	}
	woodPer := BrickKilnRecipe.Inputs["wood"]
	clayPer := BrickKilnRecipe.Inputs["clay"]
	if work.RawWood < woodPer || work.RawClay < clayPer || work.Stored >= GatherCapacity {
		work.LastAt = now
		return work
	}
	progress := work.Progress + GatherPointsBetween(BrickKilnTiming, work.LastAt, now, rate)
	rawWood := work.RawWood
	rawClay := work.RawClay
	stored := work.Stored
	for progress >= 1 && rawWood >= woodPer && rawClay >= clayPer && stored < GatherCapacity {
		progress -= 1
		rawWood -= woodPer
		rawClay -= clayPer
		stored += 1
	}
	if rawWood < woodPer || rawClay < clayPer || stored >= GatherCapacity {
		progress = 0
	}
	work.RawWood = rawWood
	work.RawClay = rawClay
	work.Stored = stored
	work.Progress = progress
	work.LastAt = now
	return work
}

// BrickFetchable 报告这一趟木 / 黏土各自拿不拿得出一车。
type BrickFetchable struct{ Wood, Clay bool }

// PickBrickFetchKind 是这一趟补哪种原料：低于门槛且拿得出一车的里挑存量最低的，平手先木后黏土；
// 只搬得出手一种就搬它，一种都挑不出交回 false。
func PickBrickFetchKind(work BrickKilnWork, fetchable BrickFetchable) (string, bool) {
	pick := ""
	pickRaw := 0.0
	for _, kind := range []string{"wood", "clay"} {
		raw := work.RawWood
		can := fetchable.Wood
		if kind == "clay" {
			raw = work.RawClay
			can = fetchable.Clay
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
