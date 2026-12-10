// index.go（TS game/world/systems/index.ts 1:1）：世界的系统与顺序，每帧按 GameSchedule 跑一遍。
// 系统变量由各系统文件定义（合同 §4），本文件只按 TS 顺序组装 22 个系统，无 applyDeferred 插入。
package world

import "tiny-town-go/internal/sim/ecs"

var GameSchedule = ecs.NewSchedule(
	AdvanceTime,
	UpdateCaravan,
	FishRecovery,
	PlaceBuilding,
	SetSitePause,
	UpgradeCamp,
	UpgradeLumberCamp,
	TradeResources,
	BuyTech,
	GrowPopulation,
	AssignJobs,
	SetPlantationCrop,
	GrowPlantations,
	GrowPlantings,
	GatherResources,
	ProcessTimber,
	ProcessSmokehouse,
	RegisterWarehouses,
	DeliverResources,
	SetMealPlan,
	ConsumeResources,
	SettleMood,
	SettleTax,
)
