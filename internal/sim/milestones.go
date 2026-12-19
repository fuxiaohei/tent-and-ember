package sim

import "math"

// milestones.go（TS core/milestones 1:1）：里程碑——判定、进度与目标条的选条。
//
// 判定是一张表（judges），数量类的读数住 counters，判定与进度共用一份。
// 日历类的两条按「窗口」判：winter-stock 只在冬 D1 判、winter-clean 只在春 D1 判，
// 窗口是一整天。只产出数据，不依赖 three / DOM。

// MilestoneFacts 是判定里程碑要的世界读数：系统与视图每帧各收一次。
type MilestoneFacts struct {
	Seconds     float64
	Finished    []PlaceableBuilding // 已建成建筑，一座一条
	Storage     ResourceStock       // 仓储合计（营地 + 仓库）
	People      int
	Meals       float64 // 仓储里的口粮份数：只数勾选的，熏鱼按价值折
	WinterNeed  float64 // 整冬要的口粮份数
	WinterClean bool    // 刚过去的那个冬天是这一局过下来的，而且没出过事
	Deliveries  int
	Trades      int
	Festivals   int // 办成的节庆场次
	Calendar    GameCalendar
	TechOwned   []string
	Parcels     []int
	Age         int
}

// MilestoneProgress 是能数进度的目标：当前 / 目标。
type MilestoneProgress struct {
	Current float64 `json:"current"`
	Target  float64 `json:"target"`
}

// MilestoneRef 是一张里程碑的规格。
type MilestoneRef = MilestoneSpec

// MilestoneFactsInput 是收读数的入参（TS milestoneFactsOf 的 input）。
type MilestoneFactsInput struct {
	Seconds     float64
	Sites       []BuildSite
	Storage     ResourceStock
	People      int
	MealChoices []MealKind
	Deliveries  int
	Trades      int
	Festivals   int
	IncidentAt  *float64 // nil = 这一局没出过事
	Age         int
	TechOwned   []string
	Parcels     []int
}

// MilestoneFactsOf 收一份判定读数（TS milestoneFactsOf）。
func MilestoneFactsOf(input MilestoneFactsInput) MilestoneFacts {
	finished := []PlaceableBuilding{}
	for _, site := range input.Sites {
		if StageAt(site, input.Seconds) == "finished" {
			finished = append(finished, site.Building)
		}
	}
	return MilestoneFacts{
		Seconds:  input.Seconds,
		Finished: finished,
		Storage:  input.Storage,
		People:   input.People,
		Meals:    MealStockOf(input.Storage, input.MealChoices),
		// 口粮份数与建筑数无关（只影响木石），建筑数传 0
		WinterNeed:  WinterConsumptionOf(input.People, 0, DaysPerSeason, input.Age, 1).Meals,
		WinterClean: WinterCleanOf(input.IncidentAt, input.Seconds),
		Deliveries:  input.Deliveries,
		Trades:      input.Trades,
		Festivals:   input.Festivals,
		Calendar:    CalendarAt(input.Seconds),
		TechOwned:   input.TechOwned,
		Parcels:     input.Parcels,
		Age:         input.Age,
	}
}

// MealStockOf 仓储里的口粮份数：只数勾选的种类，熏鱼按 MealValue 折（TS mealStockOf）。
func MealStockOf(storage ResourceStock, choices []MealKind) float64 {
	total := 0.0
	for _, kind := range choices {
		total += storage.At(kind) * MealValue[kind]
	}
	return total
}

// WinterCleanOf 刚过去的那个冬天算不算平安过冬：now 所在那一天的零点往前一季
// （TS winterCleanOf）。开局第一天也是春 D1，它前面没有冬天，不算过。
func WinterCleanOf(incidentAt *float64, now float64) bool {
	springStart := floorDay(now)
	winterStart := springStart - float64(DaysPerSeason*DayGameSeconds)
	if winterStart < 0 {
		return false
	}
	return incidentAt == nil || *incidentAt < winterStart || *incidentAt >= springStart
}

func floorDay(seconds float64) float64 {
	return float64(int64(seconds)/int64(DayGameSeconds)) * float64(DayGameSeconds)
}

// milestoneCounters 数量类里程碑的读数表：判定与进度共用（TS COUNTERS）。
var milestoneCounters = map[MilestoneID]func(MilestoneFacts) float64{
	"wood-stock":     func(f MilestoneFacts) float64 { return f.Storage.Wood },
	"plank-stock":    func(f MilestoneFacts) float64 { return f.Storage.Plank },
	"smoked-stock":   func(f MilestoneFacts) float64 { return f.Storage.SmokedFish },
	"people-grown":   func(f MilestoneFacts) float64 { return float64(f.People) },
	"coin-purse":     func(f MilestoneFacts) float64 { return f.Storage.Coin },
	"grand-festival": func(f MilestoneFacts) float64 { return float64(f.Festivals) },
	"brick-stock":    func(f MilestoneFacts) float64 { return f.Storage.Brick },
	"tool-stock":     func(f MilestoneFacts) float64 { return f.Storage.Tools },
}

// milestoneBuilt 已建成里有这一种建筑。
func milestoneBuilt(facts MilestoneFacts, building PlaceableBuilding) bool {
	return containsBuilding(facts.Finished, building)
}

// milestoneCounted 数量类：读数到门槛算。
func milestoneCounted(facts MilestoneFacts, spec MilestoneRef) bool {
	counter := milestoneCounters[spec.ID]
	return counter != nil && spec.HasTarget && counter(facts) >= spec.Target
}

// milestoneJudges 每张里程碑的判定（TS JUDGES）。
var milestoneJudges = map[MilestoneID]func(MilestoneFacts, MilestoneRef) bool{
	// timber camp 是伐木场升上来的，同算一座伐木场
	"lumber-camp": func(f MilestoneFacts, _ MilestoneRef) bool {
		return milestoneBuilt(f, "lumber-camp") || milestoneBuilt(f, "timber-camp")
	},
	"first-delivery": func(f MilestoneFacts, _ MilestoneRef) bool { return f.Deliveries >= 1 },
	"quarry": func(f MilestoneFacts, _ MilestoneRef) bool {
		return milestoneBuilt(f, "quarry") || milestoneBuilt(f, "stone-yard")
	},
	"fishery":    func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "fishery") },
	"plantation": func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "plantation") },
	"warehouse":  func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "warehouse") },
	"residence": func(f MilestoneFacts, _ MilestoneRef) bool {
		return milestoneBuilt(f, "residence") || milestoneBuilt(f, "stone-residence")
	},
	"wood-stock": milestoneCounted,
	// 冬 D1 一整天：份数够整冬就算（没人要喂不算）
	"winter-stock": func(f MilestoneFacts, _ MilestoneRef) bool {
		return f.Calendar.Season == "winter" && f.Calendar.Day == 1 &&
			f.WinterNeed > 0 && f.Meals >= f.WinterNeed
	},
	// 春 D1 一整天：刚过去的那个冬天要过下来且没出过事
	"winter-clean": func(f MilestoneFacts, _ MilestoneRef) bool {
		return f.Calendar.Season == "spring" && f.Calendar.Day == 1 && f.WinterClean
	},
	"sawmill":        func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "sawmill") },
	"smokehouse":     func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "smokehouse") },
	"first-trade":    func(f MilestoneFacts, _ MilestoneRef) bool { return f.Trades >= 1 },
	"plank-stock":    milestoneCounted,
	"smoked-stock":   milestoneCounted,
	"people-grown":   milestoneCounted,
	"coin-purse":     milestoneCounted,
	"grand-festival": milestoneCounted,
	"new-land": func(f MilestoneFacts, _ MilestoneRef) bool {
		return containsString(f.TechOwned, "land1") && len(f.Parcels) > 1
	},
	"migrant-camp":    func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "migrant-camp") },
	"clay-pit":        func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "clay-pit") },
	"iron-mine":       func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "iron-mine") },
	"brick-kiln":      func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "brick-kiln") },
	"workshop":        func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "workshop") },
	"brick-stock":     milestoneCounted,
	"tool-stock":      milestoneCounted,
	"stone-residence": func(f MilestoneFacts, _ MilestoneRef) bool { return milestoneBuilt(f, "stone-residence") },
	"machinery":       func(f MilestoneFacts, _ MilestoneRef) bool { return containsString(f.TechOwned, "machinery") },
}

// MilestoneMet 一条里程碑此刻达没达成（TS milestoneMet）。
func MilestoneMet(spec MilestoneRef, facts MilestoneFacts) bool {
	return milestoneJudges[spec.ID](facts, spec)
}

// MilestoneProgressOf 目标条的进度：数量类的给「当前 / 目标」，其余 ok=false（TS milestoneProgressOf）。
func MilestoneProgressOf(spec MilestoneRef, facts MilestoneFacts) (MilestoneProgress, bool) {
	if counter := milestoneCounters[spec.ID]; counter != nil && spec.HasTarget {
		current := counter(facts)
		if current > spec.Target {
			current = spec.Target
		}
		return MilestoneProgress{Current: floorFloat(current), Target: spec.Target}, true
	}
	if spec.ID == "winter-stock" {
		current := facts.Meals
		if current > facts.WinterNeed {
			current = facts.WinterNeed
		}
		return MilestoneProgress{Current: floorFloat(current), Target: floorFloat(facts.WinterNeed)}, true
	}
	return MilestoneProgress{}, false
}

// floorFloat = JS Math.floor（负数向下取整；原手写 int64(v)-1 对负整数会多减 1）。
func floorFloat(v float64) float64 {
	return math.Floor(v)
}

// NextMilestoneOf 目标条该显示哪一条：没达成里 age 不超过当前纪元的头一条；没有是 ok=false。
func NextMilestoneOf(done map[MilestoneID]bool, age int) (MilestoneRef, bool) {
	for _, spec := range MilestoneSpecs {
		if spec.Age <= age && !done[spec.ID] {
			return spec, true
		}
	}
	return MilestoneRef{}, false
}

// ChroncleListOf 镇志清单的选条（TS chronicleListOf，v0.4.16，泛型 T ≈ {age, at}）：
// 当前 age 全列 + 上一 age 没达成的顺延排头（表序即引导顺序），达成的过去 age 归档不出。
// 计数从返回的清单上数，与清单同源。ageOf / atOf 取出行上的 age 与达成时刻（nil = 未达成）。
func ChroncleListOf[T any](entries []T, age int, ageOf func(T) int, atOf func(T) *float64) []T {
	out := make([]T, 0, len(entries))
	for _, entry := range entries {
		a := ageOf(entry)
		if a == age || (a < age && atOf(entry) == nil) {
			out = append(out, entry)
		}
	}
	return out
}
