// index.go（TS game/world/systems/index.ts 1:1）：世界的系统与顺序，每帧按 GameSchedule 跑一遍。
// 系统变量由各系统文件定义（合同 §4），本文件只按 TS 顺序组装 33 个系统，无 applyDeferred 插入。
package world

import "tiny-town-go/internal/sim/ecs"

var GameSchedule = ecs.NewSchedule(
	AdvanceTime,
	UpdateCaravan,
	FishRecovery,
	PlaceBuilding,
	SetSitePause,
	UpgradeCamp,
	UpgradeGreatCamp,
	UpgradeLumberCamp,
	TradeResources,
	BuyResources,
	DeliverOrder,
	BuyTech,
	UnlockLand,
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
	ConfirmFestival,
	ConsumeResources,
	SettleMood,
	DepartVillagers,
	ArriveVillagers,
	SettleGuests,
	HoldFestival,
	SettlePetitions,
	SettleTax,
	SettleMilestones,
)
