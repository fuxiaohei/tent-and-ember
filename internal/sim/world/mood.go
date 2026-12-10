package world

// mood（TS game/world/systems/mood.ts 1:1）：心情结算——逐拍把节拍记录里的缺额落到
// 每个村民的心情上，用完清空。缺额的小时按比例扣、没缺的小时向基准线走（sim/mood.go）；
// 一次 tick 补多拍也逐拍走。

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// SettleMood 是心情结算（TS Game/SettleMood）：消费系统每拍记的缺额在这里落账，
// 挂进想走档记计时起点、回升清掉。
var SettleMood = ecs.NewSystem("Game/SettleMood",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"grid":      ecs.ReadResource(Grid),
		"sites":     ecs.ReadResource(Sites),
		"villagers": ecs.WriteResource(Villagers),
		"moodQueue": ecs.WriteResource(MoodQueue),
	}},
	func(ctx *ecs.SystemContext) error {
		queue := ecs.ResW[*[]MoodBeat](ctx.Resources, "moodQueue")
		beats := *queue.Get()
		if len(beats) == 0 {
			return nil
		}
		seed := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed
		sites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		villagersCell := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
		villagers := *villagersCell.Get()
		changed := false

		for _, beat := range beats {
			winter := sim.IsFrozenSeason(sim.CalendarAt(beat.At).Season)
			// 这一拍应吃的份额与应烧的份额：比例的分母，与 Game/ConsumeResources 同口径
			mealShare := float64(sim.VillagerMealSettleGameSeconds) / float64(sim.VillagerMealGameSeconds)
			if winter {
				mealShare = float64(sim.VillagerMealSettleGameSeconds) / float64(sim.VillagerWinterMealGameSeconds)
			}
			fuelShare := float64(sim.VillagerMealSettleGameSeconds) / float64(sim.VillagerFuelGameSeconds)

			misses := make(map[int]MoodMiss, len(beat.Misses))
			for _, miss := range beat.Misses {
				misses[miss.ID] = miss
			}
			for index := range villagers {
				villager := villagers[index]
				miss, hasMiss := misses[villager.ID]
				unfed, cold := 0.0, 0.0
				if hasMiss {
					unfed = miss.Unfed / mealShare
					cold = miss.Cold / fuelShare
				}
				// 对口建筑：工作地那一座；闲人或找不到工地传 nil
				var building *sim.PlaceableBuilding
				if villager.Workplace != nil {
					for _, site := range sites {
						if sim.SameCoord(&site.Coord, villager.Workplace) {
							name := site.Building
							building = &name
							break
						}
					}
				}
				mood := sim.MoodHourOf(villager.Mood, sim.MoodBaseOf(villager, building),
					unfed, cold, sim.MoodJitterAt(seed, int(beat.At), villager.ID))

				// 挂进想走档的那拍记计时起点（已记就续着），回升清掉
				var leavingSince *float64
				if mood <= sim.MoodLow {
					if villager.LeavingSince != nil {
						leavingSince = villager.LeavingSince
					} else {
						at := beat.At
						leavingSince = &at
					}
				}
				sameMood := mood == villager.Mood
				sameLeaving := (leavingSince == nil && villager.LeavingSince == nil) ||
					(leavingSince != nil && villager.LeavingSince != nil && *leavingSince == *villager.LeavingSince)
				if sameMood && sameLeaving {
					continue
				}
				changed = true
				villagers[index].Mood = mood
				villagers[index].LeavingSince = leavingSince
			}
		}

		queue.Set(&[]MoodBeat{})
		if changed {
			villagersCell.Set(&villagers)
		}
		return nil
	})
