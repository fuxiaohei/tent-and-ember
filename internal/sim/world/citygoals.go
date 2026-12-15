package world

// citygoals.go（TS game/world/systems/cityGoals 1:1）：建城收尾结算——
// 条件全满足的那一拍记下 cityCompletedAt，只记一次。

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// SettleCityGoals 是建城收尾系统（TS Game/SettleCityGoals）。
var SettleCityGoals = ecs.NewSystem("Game/SettleCityGoals",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"time":       ecs.ReadResource(Time),
		"sites":      ecs.ReadResource(Sites),
		"tech":       ecs.ReadResource(Tech),
		"expansion":  ecs.ReadResource(Expansion),
		"villagers":  ecs.ReadResource(Villagers),
		"experience": ecs.ReadResource(Experience),
		"chronicle":  ecs.WriteResource(Chronicle),
	}},
	func(ctx *ecs.SystemContext) error {
		chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
		chronicle := chronicleCell.Get()
		if chronicle.FoundedAt == nil || chronicle.CityCompletedAt != nil {
			return nil
		}
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		sites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get()
		state := ecs.ResR[*sim.ExperienceRuntime](ctx.Resources, "experience").Get().State
		cap := sim.ExperienceCapOf(state.Age, sim.ExperienceUnlocksOf(state.Age, sites, tech))
		stoneResidences := 0
		for _, site := range sites {
			if site.Building == "stone-residence" && sim.StageAt(site, now) == "finished" {
				stoneResidences++
			}
		}
		met := sim.CityGoalMet(sim.CityGoalFacts{
			Value:           state.Value,
			Cap:             cap,
			People:          len(*ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers").Get()),
			TechOwned:       techOwnedOf(tech),
			Parcels:         ecs.ResR[*ExpansionState](ctx.Resources, "expansion").Get().Parcels,
			StoneResidences: stoneResidences,
		})
		if !met {
			return nil
		}
		next := *chronicle
		completedAt := now
		next.CityCompletedAt = &completedAt
		chronicleCell.Set(&next)
		return nil
	})
