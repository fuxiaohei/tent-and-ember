package sim

// petition.go（TS core/petition 1:1）：请愿——村民隔一阵提一个愿望，
// 进池筛、摇人摇题、实现判定、落空时机都在这里。
//
// 纯数据与纯函数：世界状态从外面传，同种子同提出时刻永远同一份结果。

import "math"

// PetitionKind 是愿望的种类（TS PetitionKind）。
type PetitionKind = string

// 四种愿望（TS PetitionKind）。
const (
	PetitionBuilding   PetitionKind = "building"
	PetitionSmokedFish PetitionKind = "smoked-fish"
	PetitionFestival   PetitionKind = "festival"
	PetitionCorn       PetitionKind = "corn"
)

// PetitionWish 是一条愿望：想要什么（Building 只有 building 愿望带，空 = 无）。
type PetitionWish struct {
	Kind     PetitionKind      `json:"kind"`
	Building PlaceableBuilding `json:"building,omitempty"` // 只有 building 愿望带
}

// Petition 是当前这条愿望：提的人、提什么、什么时候提、什么时候到期。
type Petition struct {
	PetitionWish
	VillagerID int     `json:"villagerId"`
	RaisedAt   float64 `json:"raisedAt"`
	DueAt      float64 `json:"dueAt"`
}

// PetitionFestivalSlot 是愿望池里读节庆的窗口（TS PetitionPoolState.festival）。
type PetitionFestivalSlot struct {
	Until     float64 // 到开席还有多少游戏秒
	Confirmed bool
	Open      bool
}

// PetitionPoolState 是愿望池的筛选用状态：四类愿望各自够不够格都从这里读。
type PetitionPoolState struct {
	Age int
	// Techs 是已买下的科技卡：科技没解锁的建筑不进愿望池（v0.4.8）。
	Techs       []string
	Present     []PlaceableBuilding // 镇上已经有的建筑（含在建）：升级系归一后有的不进池
	MealChoices []MealKind          // 小镇口粮勾选
	SmokedFish  float64             // 营地 + 仓库的熏鱼存货
	Festival    PetitionFestivalSlot
	CornOwned   bool // 买了 Corn 科技没有
	BerryFarms  int  // 还在种莓果的种植园座数
}

// PetitionPoolOf 现在做得成的愿望池：building 每座缺的建筑各一条，其余三类够格各一条。
// 摇不出就是空池（这一期空着，到下一个节点再试）。
func PetitionPoolOf(state PetitionPoolState) []PetitionWish {
	present := make([]PlaceableBuilding, 0, len(state.Present))
	for _, building := range state.Present {
		present = append(present, UpgradeFamilyOf(building))
	}
	pool := []PetitionWish{}
	for _, building := range BuildMenuOf(state.Age, state.Techs) {
		if containsBuilding(present, building) {
			continue
		}
		pool = append(pool, PetitionWish{Kind: PetitionBuilding, Building: building})
	}
	if !containsMeal(state.MealChoices, "smoked-fish") && state.SmokedFish > 0 {
		pool = append(pool, PetitionWish{Kind: PetitionSmokedFish})
	}
	// AGE II 起、一年只开一次窗：2 天内有节、还没确认、还在截止前
	festival := state.Festival
	if state.Age >= 2 && festival.Open && !festival.Confirmed &&
		festival.Until <= 2*float64(DayGameSeconds) {
		pool = append(pool, PetitionWish{Kind: PetitionFestival})
	}
	if state.CornOwned && state.BerryFarms > 0 {
		pool = append(pool, PetitionWish{Kind: PetitionCorn})
	}
	return pool
}

// PetitionOf 从池子里摇下一条：愿望等概率、提的人在名单里等概率；
// 池子或名单空交 nil（TS petitionOf）。
func PetitionOf(mapSeed uint32, at float64, pool []PetitionWish, villagerIDs []int) *Petition {
	if len(pool) == 0 || len(villagerIDs) == 0 {
		return nil
	}
	rng := Mulberry32(MixSeed(mapSeed, u32(int64(at))))
	wish := pool[int(rng()*float64(len(pool)))]
	villagerID := villagerIDs[int(rng()*float64(len(villagerIDs)))]
	return &Petition{
		PetitionWish: wish,
		VillagerID:   villagerID,
		RaisedAt:     at,
		DueAt:        at + float64(PetitionLifeGameSeconds),
	}
}

// PetitionFestivalAt festival 愿望指向的那场节：提出时刻后的第一场（TS petitionFestivalAt）。
func PetitionFestivalAt(petition Petition, seed uint32) float64 {
	return NextFestivalAt(petition.RaisedAt, seed)
}

// PetitionFestivalRecord 是最近一场节庆的记录（TS PetitionWorld.festival）。
type PetitionFestivalRecord struct {
	LastFestivalAt *float64 // nil = 还没办过
	LastResult     *string  // nil / "grand" / "missed"（TS 三态）
}

// PetitionWorld 是愿望实现判定的世界读面。
type PetitionWorld struct {
	Built       []PlaceableBuilding // 已经建成的建筑
	MealChoices []MealKind          // 小镇口粮勾选
	Crops       []CropId            // 各种植园现在种什么
	Festival    PetitionFestivalRecord
	Seed        uint32 // 地图种子：定位「那场节」
}

// PetitionFulfilled 愿望实现了没有：四种判定各一条（TS petitionFulfilled）。
func PetitionFulfilled(petition Petition, world PetitionWorld) bool {
	switch petition.Kind {
	case PetitionBuilding:
		if petition.Building == "" {
			return false
		}
		for _, entry := range world.Built {
			if UpgradeFamilyOf(entry) == petition.Building {
				return true
			}
		}
		return false
	case PetitionSmokedFish:
		return containsMeal(world.MealChoices, "smoked-fish")
	case PetitionFestival:
		at := PetitionFestivalAt(petition, world.Seed)
		return world.Festival.LastFestivalAt != nil &&
			*world.Festival.LastFestivalAt == at && world.Festival.LastResult != nil && *world.Festival.LastResult == "grand"
	case PetitionCorn:
		return containsCrop(world.Crops, "corn")
	}
	return false
}

// PetitionFallAt 这条愿望到点落空的时刻：普通愿望到 DueAt；festival 愿望等不到期——
// 那场节的截止没确认（confirmedFor 不是那场）就当场落空（TS petitionFallAt）。
func PetitionFallAt(petition Petition, seed uint32, confirmedFor *float64) float64 {
	if petition.Kind != PetitionFestival {
		return petition.DueAt
	}
	at := PetitionFestivalAt(petition, seed)
	deadline := FestivalDeadlineAt(CalendarAt(at).Year, seed)
	if confirmedFor != nil && *confirmedFor == at {
		return petition.DueAt
	}
	return math.Min(petition.DueAt, deadline)
}

// PetitionNodeAfter 提出节点：after 之后第一个到点的提出钟点（正好卡在钟点上算到了）。
func PetitionNodeAfter(after float64) float64 {
	day := math.Floor(after/float64(DayGameSeconds)) * float64(DayGameSeconds)
	node := day + PetitionHour*3600
	if node >= after {
		return node
	}
	return node + float64(DayGameSeconds)
}

// containsBuilding 建筑表里有没有这一座（伐木场系由调用方归一后再查）。
func containsBuilding(list []PlaceableBuilding, building PlaceableBuilding) bool {
	for _, one := range list {
		if one == building {
			return true
		}
	}
	return false
}

// containsMeal 口粮勾选里有没有这一样。
func containsMeal(list []MealKind, meal MealKind) bool {
	for _, one := range list {
		if one == meal {
			return true
		}
	}
	return false
}

// containsCrop 种植清单里有没有这一样。
func containsCrop(list []CropId, crop CropId) bool {
	for _, one := range list {
		if one == crop {
			return true
		}
	}
	return false
}
