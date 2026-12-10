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
