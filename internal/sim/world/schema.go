// schema.go（TS game/world/schema.ts 1:1）：ECS 描述符 + HostInputState（纯数据类型已在 sim）。
package world

import (
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

var (
	Grid  = ecs.NewResource[*sim.MapShape]("Game/Grid")
	Tiles = ecs.NewResource[*sim.TileMap]("Game/Tiles")
	Props = ecs.NewResource[*sim.MapProps]("Game/Props")
	Fish  = ecs.NewResource[*sim.FishMap]("Game/Fish")
	// Expansion 是拓土状态：方向与已解锁块号；四块地的静态数据开局全量算好，解锁只翻开关（v0.4.8）。
	Expansion   = ecs.NewResource[*ExpansionState]("Game/Expansion")
	Time        = ecs.NewResource[*sim.WorldTime]("Game/Time")
	Sites       = ecs.NewResource[*[]sim.BuildSite]("Game/Sites")
	CaravanPost = ecs.NewResource[*sim.CaravanPostSpot]("Game/CaravanPost") // nil = 没旗标
	Caravan     = ecs.NewResource[*sim.CaravanTrip]("Game/Caravan")         // nil = 空窗
	Roads       = ecs.NewResource[*[]sim.RoadLink]("Game/Roads")
	Harvests    = ecs.NewResource[*[]sim.SiteHarvest]("Game/Harvests")
	Plantations = ecs.NewResource[*[]sim.PlantationFarm]("Game/Plantations")
	Sawmills    = ecs.NewResource[*[]sim.SawmillWork]("Game/Sawmills")
	Smokehouses = ecs.NewResource[*[]sim.SmokehouseWork]("Game/Smokehouses")
	BrickKilns  = ecs.NewResource[*[]sim.BrickKilnWork]("Game/BrickKilns")
	Workshops   = ecs.NewResource[*[]sim.WorkshopWork]("Game/Workshops")
	Storage     = ecs.NewResource[*sim.StoreState]("Game/Storage")
	Carts       = ecs.NewResource[*[]sim.CartTrip]("Game/Carts")
	Supplies    = ecs.NewResource[*sim.SupplyState]("Game/Supplies")
	Consumption = ecs.NewResource[*sim.ConsumptionState]("Game/Consumption")
	SnowCover   = ecs.NewResource[*sim.SnowCoverState]("Game/SnowCover")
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

// ExpansionState 是拓土状态（TS world/schema.ExpansionState）。
type ExpansionState struct {
	Direction sim.ExpansionDirection
	// Parcels 是已解锁的块号（0 = 主岛）。
	Parcels []int
}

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
	// SelectVillager 是选中的村民 id（名片读数用，v0.4.0）；nil=没选。
	SelectVillager *int
	// UpgradeQuarry 是这一帧要升级成石料场的采石场（v0.4.8）；消费后清空。
	UpgradeQuarry *sim.TileCoord
	// UpgradeResidence 是这一帧要升级成石造住宅的住宅（v0.4.8）；消费后清空。
	UpgradeResidence *sim.TileCoord
	// WeatherPin 是调试栏钉住的天气（"snow" 满雪 / 其它清零 / nil 自动），不是一次性输入。
	WeatherPin *string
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

// —— v0.4.0 世界状态（镇志 / 节庆 / 请愿 / 订单 / 迁入）：定义已搬 sim 包
// （core/save 要序列化它们，sim 是依赖根），此处别名保 world 侧引用不动 ——

// MilestoneEntry 是镇志里的一条：哪张里程碑、什么时候达成。
type MilestoneEntry = sim.MilestoneEntry

// ChronicleEvent 是大事记一条：离乡 / 迁入（节庆 / 请愿 / 订单后片往里加类型）。
type ChronicleEvent = sim.ChronicleEvent

// ChronicleState 是镇志：已达成的里程碑与几件会数的事。
type ChronicleState = sim.ChronicleState

// ArrivalPerson 是门外客人一个：名字与外貌种子（id / 住址在收下那刻才定）。
type ArrivalPerson = sim.ArrivalPerson

// ArrivalsState 是这一波在等答复的客人：入口点 → 中心一路走进来，等 GuestWaitGameSeconds。
type ArrivalsState = sim.ArrivalsState

// FestivalState 是节庆：确认过的那一场、最近一场的时刻与结果；入档。
type FestivalState = sim.FestivalState

// PetitionLast 是最近了结的那条愿望与结果。
type PetitionLast = sim.PetitionLast

// PetitionState 是请愿：当前这条愿望、下一条的提出时刻、最近了结的一条；入档。
type PetitionState = sim.PetitionState

// OrdersState 是本次来访的订单：到场摇好的组合单 + 已交割的序号。
type OrdersState = sim.OrdersState
