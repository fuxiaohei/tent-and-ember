// schema.go（TS game/world/schema.ts 1:1）：ECS 描述符 + HostInputState（纯数据类型已在 sim）。
package world

import (
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

var (
	Grid        = ecs.NewResource[*sim.MapShape]("Game/Grid")
	Tiles       = ecs.NewResource[*sim.TileMap]("Game/Tiles")
	Props       = ecs.NewResource[*sim.MapProps]("Game/Props")
	Fish        = ecs.NewResource[*sim.FishMap]("Game/Fish")
	Time        = ecs.NewResource[*sim.WorldTime]("Game/Time")
	Sites       = ecs.NewResource[*[]sim.BuildSite]("Game/Sites")
	CaravanPost = ecs.NewResource[*sim.CaravanPostSpot]("Game/CaravanPost") // nil = 没旗标
	Caravan     = ecs.NewResource[*sim.CaravanTrip]("Game/Caravan")         // nil = 空窗
	Roads       = ecs.NewResource[*[]sim.RoadLink]("Game/Roads")
	Harvests    = ecs.NewResource[*[]sim.SiteHarvest]("Game/Harvests")
	Plantations = ecs.NewResource[*[]sim.PlantationFarm]("Game/Plantations")
	Sawmills    = ecs.NewResource[*[]sim.SawmillWork]("Game/Sawmills")
	Smokehouses = ecs.NewResource[*[]sim.SmokehouseWork]("Game/Smokehouses")
	Storage     = ecs.NewResource[*sim.StoreState]("Game/Storage")
	Carts       = ecs.NewResource[*[]sim.CartTrip]("Game/Carts")
	Consumption = ecs.NewResource[*sim.ConsumptionState]("Game/Consumption")
	MealPlan    = ecs.NewResource[*sim.MealPlanState]("Game/MealPlan")
	Villagers   = ecs.NewResource[*[]sim.Villager]("Game/Villagers")
	Plantings   = ecs.NewResource[*[]sim.PlantingWork]("Game/Plantings")
	Tech        = ecs.NewResource[*sim.TechState]("Game/Tech") // nil = 什么都没买
	Experience  = ecs.NewResource[*sim.ExperienceRuntime]("Game/Experience")
	MoodQueue   = ecs.NewResource[*[]MoodBeat]("Game/MoodQueue") // 不入档，结算完就清（v0.4.0）
	Chronicle   = ecs.NewResource[*ChronicleState]("Game/Chronicle")
	Arrivals    = ecs.NewResource[*ArrivalsState]("Game/Arrivals") // nil = 门口没人
	Festival    = ecs.NewResource[*FestivalState]("Game/Festival")
	Petitions   = ecs.NewResource[*PetitionState]("Game/Petition")
	Orders      = ecs.NewResource[*OrdersState]("Game/Orders")
	HostInput   = ecs.NewService[*HostInputState]("Game/HostInput")
)

// SitePauseRequest 是暂停 / 恢复一座生产建筑（TS world/schema.SitePauseRequest）。
// ⚠ 合同 §3 逐字块写 `sim.SitePauseRequest`，但 sim 无此类型；TS 就定义在
// world/schema.ts，故按 TS 落位在本文件（见交付报告「存疑点 1」）。
type SitePauseRequest struct {
	Coord  sim.TileCoord `json:"coord"`
	Paused bool          `json:"paused"`
}

// PlantationCropRequest 是换种请求（TS HostInputState.plantationCrop 的形状）：
// 这一帧要把哪座种植园改成种什么。形状照合同 §A 逐字（不带 json tag）。
type PlantationCropRequest struct {
	Coord sim.TileCoord
	Crop  string
}

// HostInputState 是宿主输入（TS world/schema.HostInputState）：消费即清空。
// MealChoices 用 nil / 空切片区分「没改」与「改成空（规范化回默认）」，
// 与 TS 的 undefined / [] 一一对应（见交付报告「存疑点 2」）。
type HostInputState struct {
	RealSeconds       float64
	Speed             *int // 0=暂停也是一次请求；nil=没请求
	Place             *sim.PlaceRequest
	SitePause         *SitePauseRequest
	UpgradeCamp       *bool
	Trade             *sim.TradeRequest
	BuyTech           *string  // "" 无意义；nil=没点
	MealChoices       []string // nil=没改
	UpgradeLumberCamp *sim.TileCoord
	// PlantationCrop 是这一帧要把哪座种植园改成种什么；消费后清空。
	PlantationCrop *PlantationCropRequest
	// Guests 是门外客人的答复："accept"/"reject"；nil=没点（TS input.guests）。
	Guests *string
	// ConfirmFestival 是 Town 面板的「确认办节」；nil=没点（TS input.confirmFestival）。
	ConfirmFestival *bool
	// Buy 是用金币买货（TS input.buy）；nil=没点。
	Buy *sim.TradeRequest
	// DeliverOrder 是交割第几张订单；nil=没点（TS input.deliverOrder）。
	DeliverOrder *int
	// UpgradeGreatCamp 是大营建镇（found-town，v0.4.0）；nil=没点。
	UpgradeGreatCamp *bool
}

// MoodMiss 是一拍一个人的缺额（TS world/schema.MoodMiss）。
type MoodMiss struct {
	ID    int     `json:"id"`
	Unfed float64 `json:"unfed"`
	Cold  float64 `json:"cold"`
}

// MoodBeat 是一拍的心情节拍记录：哪一拍、谁缺多少；不入档，结算完就清（TS MoodBeat）。
type MoodBeat struct {
	At     float64    `json:"at"`
	Misses []MoodMiss `json:"misses"`
}

// MilestoneEntry 是镇志里的一条：哪张里程碑、什么时候达成。
type MilestoneEntry struct {
	ID string  `json:"id"`
	At float64 `json:"at"`
}

// ChronicleEvent 是大事记一条：离乡 / 迁入（节庆 / 请愿 / 订单后片往里加类型）。
type ChronicleEvent struct {
	Type string  `json:"type"` // "departure" / "arrival"
	At   float64 `json:"at"`
	Name string  `json:"name"`
}

// ChronicleState 是镇志：已达成的里程碑与几件会数的事（TS world/schema.ChronicleState）。
type ChronicleState struct {
	Milestones []MilestoneEntry `json:"milestones"`
	Deliveries int              `json:"deliveries"`
	Trades     int              `json:"trades"`
	TradeValue float64          `json:"tradeValue"`
	IncidentAt *float64         `json:"incidentAt"`
	Festivals  int              `json:"festivals"`
	Petitions  int              `json:"petitions"`
	Orders     int              `json:"orders"`
	FoundedAt  *float64         `json:"foundedAt"`
	Events     []ChronicleEvent `json:"events"`
	Departures int              `json:"departures"`
}

// ArrivalPerson 是门外客人一个：名字与外貌种子（id / 住址在收下那刻才定）。
type ArrivalPerson struct {
	Name string `json:"name"`
	Seed uint32 `json:"seed"`
}

// ArrivalsState 是这一波在等答复的客人：入口点 → 中心一路走进来，等 GuestWaitGameSeconds。
type ArrivalsState struct {
	DepartAt float64         `json:"departAt"` // 从入口点出发的时刻（波次 08:00 那拍）
	ArriveAt float64         `json:"arriveAt"` // 走到中心的时刻
	Route    []sim.TileCoord `json:"route"`    // 入口点 → 中心的路线（含两端）
	People   []ArrivalPerson `json:"people"`
}

// FestivalState 是节庆：确认过的那一场、最近一场的时刻与结果；入档。
type FestivalState struct {
	// ConfirmedFor 是确认过的那场的开席游戏秒；和当年那场对不上就当没确认（跨年自动作废）。
	ConfirmedFor   *float64 `json:"confirmedFor"`
	LastFestivalAt *float64 `json:"lastFestivalAt"`
	LastResult     string   `json:"lastResult"` // "" / "grand" / "missed"
}

// PetitionLast 是最近了结的那条愿望与结果。
type PetitionLast struct {
	Petition sim.Petition `json:"petition"`
	Result   string       `json:"result"` // "done" / "fall"
}

// PetitionState 是请愿：当前这条愿望、下一条的提出时刻、最近了结的一条；入档。
type PetitionState struct {
	Current *sim.Petition `json:"current"` // nil = 没有愿望
	NextAt  *float64      `json:"nextAt"`  // nil = 还没定节点（营地没建成）
	Last    *PetitionLast `json:"last"`    // nil = 还没有了结过
}

// OrdersState 是本次来访的订单：到场摇好的组合单 + 已交割的序号；
// 行程结束即清，入档只为读档不丢交割（TS world/schema.OrdersState）。
type OrdersState struct {
	Orders []sim.TradeOrder `json:"orders"`
	Done   []int            `json:"done"` // 已交割的订单序号
}
