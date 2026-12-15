package world

// consumption（TS game/world/systems/consumption.ts 1:1）：人口消耗——每小时按仓储余量与
// 勾选的口粮扣食物 / 鱼 / 熏鱼与维护木石，同节拍结算经验；资源栏趋势按净速率现算。

import (
	"math"
	"slices"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// consExperienceEqual 判「这一小时经验动没动」。TS settleExperienceHour 没变就交回同一个
// 对象（恒等比较）；Go 值语义降级为值相等（合同 §1）。Notice 带切片字段（v0.4.0），
// 不能整体 ==，逐字段比。
func consExperienceEqual(a, b sim.ExperienceRuntime) bool {
	if a.State != b.State || len(a.Notices) != len(b.Notices) {
		return false
	}
	for index := range a.Notices {
		x, y := a.Notices[index], b.Notices[index]
		if x.Reason != y.Reason || x.Delta != y.Delta || x.ID != y.ID || x.Goal != y.Goal ||
			!slices.Equal(x.Order, y.Order) {
			return false
		}
	}
	return true
}

// SetMealPlan 是小镇口粮选择：读这一帧的请求，规范化后写进 MealPlan；没变不写。
var SetMealPlan = ecs.NewSystem("Game/SetMealPlan",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{"mealPlan": ecs.WriteResource(MealPlan)},
		Services:  map[string]ecs.ServiceAccess{"input": ecs.Use[*HostInputState](HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		mealPlanCell := ecs.ResW[*sim.MealPlanState](ctx.Resources, "mealPlan")

		request := input.MealChoices
		input.MealChoices = nil // 消费即清空（TS services.input.mealChoices = undefined）
		if request == nil {
			return nil
		}
		choices := sim.NormalizeMealChoices(request)
		current := mealPlanCell.Get().Choices
		same := len(choices) == len(current) && slices.Equal(choices, current)
		if !same {
			mealPlanCell.Set(&sim.MealPlanState{Choices: choices})
		}
		return nil
	})

// ConsumeResources 是人口消耗：每小时结算一次，排在送货之后，同一 tick 到货的食物先入库。
//
// 食物 / 鱼按仓储余量加权抽：平时每人 1/12 份、冬天 1/8 份；冬天另按每人 1/8 份扣木材。
// 建筑日常维护每座每天 1 点木柴、AGE2 起每两座向上取整 1 点石头，同节拍按小时摊扣，扣到 0 为止。
// 库存不够就少扣、记缺口；经验按缺口记事（sim/experience.go），同一个小时节拍顺带结算。
// 资源栏的趋势方向也在这里判：按净速率（sim/trend.go）现算，方向变了就写回。
var ConsumeResources = ecs.NewSystem("Game/ConsumeResources",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"time":        ecs.ReadResource(Time),
		"grid":        ecs.ReadResource(Grid),
		"sites":       ecs.ReadResource(Sites),
		"harvests":    ecs.ReadResource(Harvests),
		"sawmills":    ecs.ReadResource(Sawmills),
		"smokehouses": ecs.ReadResource(Smokehouses),
		"brickKilns":  ecs.ReadResource(BrickKilns),
		"workshops":   ecs.ReadResource(Workshops),
		"plantations": ecs.ReadResource(Plantations),
		"supplies":    ecs.ReadResource(Supplies),
		"villagers":   ecs.ReadResource(Villagers),
		"storage":     ecs.WriteResource(Storage),
		"consumption": ecs.WriteResource(Consumption),
		"mealPlan":    ecs.ReadResource(MealPlan),
		"experience":  ecs.WriteResource(Experience),
		"chronicle":   ecs.WriteResource(Chronicle),
		"tech":        ecs.ReadResource(Tech),
		"moodQueue":   ecs.WriteResource(MoodQueue),
	}},
	func(ctx *ecs.SystemContext) error {
		timeCell := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		gridCell := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		sitesCell := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		villagersCell := ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers")
		storageCell := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		consumptionCell := ecs.ResW[*sim.ConsumptionState](ctx.Resources, "consumption")
		mealPlanCell := ecs.ResR[*sim.MealPlanState](ctx.Resources, "mealPlan")
		experienceCell := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")
		techCell := ecs.ResR[*sim.TechState](ctx.Resources, "tech")
		harvests := *ecs.ResR[*[]sim.SiteHarvest](ctx.Resources, "harvests").Get()
		sawmills := *ecs.ResR[*[]sim.SawmillWork](ctx.Resources, "sawmills").Get()
		smokehouses := *ecs.ResR[*[]sim.SmokehouseWork](ctx.Resources, "smokehouses").Get()
		brickKilns := *ecs.ResR[*[]sim.BrickKilnWork](ctx.Resources, "brickKilns").Get()
		workshops := *ecs.ResR[*[]sim.WorkshopWork](ctx.Resources, "workshops").Get()
		plantations := *ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations").Get()
		supplies := ecs.ResR[*sim.SupplyState](ctx.Resources, "supplies").Get()

		now := timeCell.Get().Seconds
		state := consumptionCell.Get()
		choices := mealPlanCell.Get().Choices
		store := storageCell.Get()
		people := len(*villagersCell.Get())
		sites := *sitesCell.Get()
		aggregate := store.Camp
		for _, warehouse := range store.Warehouses {
			aggregate = sim.AddStock(aggregate, warehouse.Stock)
		}
		last := state.Last
		lastAt := state.LastMealAt
		experience := experienceCell.Get()
		// 这一趟里纪元与解锁项不变，上限算一次就够
		age := experience.State.Age
		cap := sim.ExperienceCapOf(age, sim.ExperienceUnlocksOf(age, sites, techCell.Get()))
		var eatenFood, eatenFish, eatenSmokedFish, eatenWood, upkeepWood, upkeepStone float64
		// 这一趟各拍的心情节拍：谁缺多少，交给 Game/SettleMood 逐拍结算（v0.4.0）
		var beats []MoodBeat
		seed := gridCell.Get().Seed
		ids := make([]int, 0, people)
		for _, villager := range *villagersCell.Get() {
			ids = append(ids, villager.ID)
		}
		machinery := sim.MachineryRateOf(techOwnedOf(techCell.Get()))
		villagers := *villagersCell.Get()

		// 平时的口粮份数；冬天吃得快，柴火按自己那一份（VillagerFuelGameSeconds）
		share := float64(sim.VillagerMealSettleGameSeconds) / float64(sim.VillagerMealGameSeconds)
		winterShare := float64(sim.VillagerMealSettleGameSeconds) / float64(sim.VillagerWinterMealGameSeconds)
		fuelShare := float64(sim.VillagerMealSettleGameSeconds) / float64(sim.VillagerFuelGameSeconds)
		upkeepShare := float64(sim.VillagerMealSettleGameSeconds) / float64(sim.DayGameSeconds)

		// 一个评估时刻的速率事实：各产线状态拍平成 sim.TrendFacts 的输入；
		// 速率参数按评估时刻取，到岗 / 建成用当下。
		trendFacts := func(at float64) sim.TrendFacts {
			cal := sim.CalendarAt(at)
			omen := sim.OmenOf(seed, cal.Year)
			finished := make([]sim.BuildSite, 0, len(sites))
			for _, site := range sites {
				if sim.StageAt(site, now) == "finished" {
					finished = append(finished, site)
				}
			}
			efficiencyOfSite := func(site sim.BuildSite) float64 {
				if site.Paused {
					return 0
				}
				return sim.EfficiencyOf(
					sim.PlaceableBuilding(site.Building),
					site.Workers,
					villagers,
					now,
					func(v sim.Villager) float64 { return sim.MoodRateOf(v.Mood) },
					homeBonusOf(supplies),
				) * machinery
			}
			gather := []sim.GatherRateFact{}
			for _, site := range finished {
				spec, ok := sim.GatherSpecs[site.Building]
				if !ok {
					continue
				}
				var siteHarvest *sim.SiteHarvest
				for j := range harvests {
					if sim.SameCoord(&harvests[j].Camp, &site.Coord) {
						siteHarvest = &harvests[j]
						break
					}
				}
				ready := siteHarvest != nil && siteHarvest.Target != nil && !sim.IsHarvestFull(*siteHarvest)
				gather = append(gather, sim.GatherRateFact{
					Resource:   spec.Resource,
					Timing:     sim.GatherTimingOf(spec),
					Efficiency: efficiencyOfSite(site),
					Ready:      ready,
				})
			}
			process := []sim.ProcessRateFact{}
			pushProcess := func(recipe sim.ProcessRecipe, timing sim.ProcessTiming, coord sim.TileCoord, stored float64, raws map[string]float64) {
				var site *sim.BuildSite
				for i := range finished {
					if sim.SameCoord(&finished[i].Coord, &coord) {
						site = &finished[i]
						break
					}
				}
				if site == nil {
					return
				}
				ready := stored < float64(sim.GatherCapacity)
				if ready {
					for _, kind := range sim.ResourceKinds {
						if raws[kind] < recipe.Inputs[kind] {
							ready = false
							break
						}
					}
				}
				process = append(process, sim.ProcessRateFact{
					Recipe:     recipe,
					Timing:     timing,
					Efficiency: efficiencyOfSite(*site),
					Ready:      ready,
				})
			}
			for _, mill := range sawmills {
				pushProcess(sim.SawmillRecipe, sim.SawmillTiming, mill.Coord, mill.Stored, map[string]float64{"wood": mill.Raw})
			}
			for _, shop := range smokehouses {
				pushProcess(sim.SmokehouseRecipe, sim.SmokehouseTiming, shop.Coord, shop.Stored, map[string]float64{
					"wood": shop.RawWood, "fish": shop.RawFish,
				})
			}
			for _, kiln := range brickKilns {
				pushProcess(sim.BrickKilnRecipe, sim.BrickKilnTiming, kiln.Coord, kiln.Stored, map[string]float64{
					"wood": kiln.RawWood, "clay": kiln.RawClay,
				})
			}
			for _, forge := range workshops {
				pushProcess(sim.WorkshopRecipe, sim.WorkshopTiming, forge.Coord, forge.Stored, map[string]float64{
					"wood": forge.RawWood, "metal": forge.RawMetal,
				})
			}
			farms := []sim.FarmRateFact{}
			for _, farm := range plantations {
				var site *sim.BuildSite
				for i := range finished {
					if finished[i].Building == "plantation" && sim.SameCoord(&finished[i].Coord, &farm.Coord) {
						site = &finished[i]
						break
					}
				}
				if site == nil {
					continue
				}
				ready := false
				if farm.Stored < float64(sim.GatherCapacity) {
					for _, field := range farm.Fields {
						if stage, ok := sim.FieldStageOf(field); ok && stage == "ripe" && sim.FieldRemainingOf(field) > 0 {
							ready = true
							break
						}
					}
				}
				farms = append(farms, sim.FarmRateFact{
					Crop:       farm.Crop,
					Efficiency: efficiencyOfSite(*site),
					Ready:      ready,
				})
			}
			fuelRate := 1.0
			if sim.OmenSeasonOf(omen) == cal.Season {
				fuelRate = sim.FuelRateOf(omen)
			}
			return sim.TrendFacts{
				Hours:       sim.ClockAt(at).Hours,
				Winter:      sim.IsFrozenSeason(cal.Season),
				People:      people,
				Buildings:   len(finished),
				Age:         age,
				FuelRate:    fuelRate,
				Stock:       aggregate,
				MealChoices: choices,
				Gather:      gather,
				Process:     process,
				Farms:       farms,
			}
		}

		// 趋势：评估时刻量化到整半点（和整点的扣粮错开），方向变了才写
		trends := sim.ResourceTrends(trendFacts(sim.TrendSlotAt(now)))
		settle := float64(sim.VillagerMealSettleGameSeconds)
		dueEnd := math.Floor(now/settle) * settle
		if dueEnd <= state.LastMealAt {
			if trends != store.Trends {
				next := *store
				next.Trends = trends
				storageCell.Set(&next)
			}
			return nil
		}

		var incidentAt *float64 // 这一趟里最近一次出事（断粮 / 维护欠费）的小时时刻；没出过是 nil
		for at := state.LastMealAt + settle; at <= dueEnd; at += settle {
			cal := sim.CalendarAt(at)
			winter := sim.IsFrozenSeason(cal.Season)
			mealIndex := int(math.Floor(at / settle))
			mealShare := share
			if winter {
				mealShare = winterShare
			}
			// 柴火年景倍率：年景属于这一季才生效（v0.4.0 consumption 的 fuelRate）
			omen := sim.OmenOf(seed, cal.Year)
			fuelRate := 1.0
			if sim.OmenSeasonOf(omen) == cal.Season {
				fuelRate = sim.FuelRateOf(omen)
			}
			result := sim.ConsumeCycle(
				aggregate,
				people,
				winter,
				sim.MealRng(seed, mealIndex),
				mealShare,
				fuelShare,
				choices,
				fuelRate,
			)
			// 这一拍谁缺多少：按另一条随机序列摇的置换对到村民 id（v0.4.0）
			order := sim.MealPeopleOf(seed, mealIndex, ids)
			misses := make([]MoodMiss, len(result.People))
			for index, miss := range result.People {
				misses[index] = MoodMiss{ID: order[index], Unfed: miss.Unfed, Cold: miss.Cold}
			}
			beats = append(beats, MoodBeat{At: at, Misses: misses})
			aggregate = result.Stock
			eatenFood += result.Tally.Food
			eatenFish += result.Tally.Fish
			eatenSmokedFish += result.Tally.SmokedFish
			eatenWood += result.Tally.Wood

			// 建筑日常维护：每天的量摊到每小时，只数已经建成的；AGE2 起才收石头
			finished := 0
			for _, site := range sites {
				if sim.StageAt(site, at) == "finished" {
					finished++
				}
			}
			upkeep := sim.UpkeepCostOf(finished, age)
			payWood := math.Min(upkeep.Wood*upkeepShare, aggregate.Wood)
			payStone := math.Min(upkeep.Stone*upkeepShare, aggregate.Stone)
			aggregate.Wood -= payWood
			aggregate.Stone -= payStone
			upkeepWood += payWood
			upkeepStone += payStone

			// 经验：断粮 = 饭没吃足；维护欠费 = 当纪元该收的都拿不出（AGE1 看木柴、AGE2 起木柴石头都拿不出，有木柴能扣就不算）
			starved := result.Tally.Unfed > 1e-6
			upkeepShort := upkeep.Wood+upkeep.Stone > 0 && payWood == 0 && payStone == 0
			if starved || upkeepShort {
				incidentAt = &at
			}
			// TS：experience = settleExperienceHour(experience, …)——没变就还是原来那个对象
			next := sim.SettleExperienceHour(*experience, sim.ExperienceEvents{
				Starved: starved, UpkeepShort: upkeepShort, Inhabited: people > 0,
			}, at, cap)
			if !consExperienceEqual(next, *experience) {
				experience = &next
			}

			last = sim.ConsumptionLast{MealTally: result.Tally, At: at}
			lastAt = at
		}

		var costs []sim.ResourceCost
		if eatenFood > 0 {
			costs = append(costs, sim.ResourceCost{Kind: "food", Amount: eatenFood})
		}
		if eatenFish > 0 {
			costs = append(costs, sim.ResourceCost{Kind: "fish", Amount: eatenFish})
		}
		if eatenSmokedFish > 0 {
			costs = append(costs, sim.ResourceCost{Kind: "smoked-fish", Amount: eatenSmokedFish})
		}
		if eatenWood+upkeepWood > 0 {
			costs = append(costs, sim.ResourceCost{Kind: "wood", Amount: eatenWood + upkeepWood})
		}
		if upkeepStone > 0 {
			costs = append(costs, sim.ResourceCost{Kind: "stone", Amount: upkeepStone})
		}
		camp := store.Camp
		warehouses := store.Warehouses
		if len(costs) > 0 {
			stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
			stocks = append(stocks, store.Camp)
			for _, warehouse := range store.Warehouses {
				stocks = append(stocks, warehouse.Stock)
			}
			// 合计是按同一份库存扣出来的，付不起只可能是接线错了；先不推进，下一帧重试
			paid, canPay := sim.SpendResources(stocks, costs)
			if !canPay {
				return nil
			}
			camp = paid[0]
			warehouses = make([]sim.WarehouseStore, len(store.Warehouses))
			for index, warehouse := range store.Warehouses {
				warehouses[index] = warehouse
				warehouses[index].Stock = paid[index+1]
			}
		}
		// TS 无条件 storage.set({...store, camp, warehouses, trends})
		storageCell.Set(&sim.StoreState{
			Camp:       camp,
			Warehouses: warehouses,
			Trends:     trends,
		})
		// TS：experience !== resources.experience.get() 才写（恒等 → Go 指针比较）
		if experience != experienceCell.Get() {
			experienceCell.Set(experience)
		}
		if incidentAt != nil {
			chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
			chronicle := *chronicleCell.Get()
			chronicle.IncidentAt = incidentAt
			chronicleCell.Set(&chronicle)
		}
		if len(beats) > 0 {
			queue := ecs.ResW[*[]MoodBeat](ctx.Resources, "moodQueue")
			all := append(append([]MoodBeat(nil), *queue.Get()...), beats...)
			queue.Set(&all)
		}
		consumptionCell.Set(&sim.ConsumptionState{LastMealAt: lastAt, Last: last})
		return nil
	})
