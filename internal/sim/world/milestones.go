package world

// milestones（TS game/world/systems/milestones.ts 1:1）：里程碑结算——
// 每帧对没达成的逐条判，达成一条送经验 + 记进镇志。排在调度最后，
// 判定用的读数当帧已经结完；同一条只达成一次，达成顺序就是镇志的顺序。

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// SettleMilestones 是里程碑结算系统（TS Game/SettleMilestones）。
var SettleMilestones = ecs.NewSystem("Game/SettleMilestones",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":       ecs.ReadResource(Time),
			"sites":      ecs.ReadResource(Sites),
			"villagers":  ecs.ReadResource(Villagers),
			"storage":    ecs.ReadResource(Storage),
			"mealPlan":   ecs.ReadResource(MealPlan),
			"tech":       ecs.ReadResource(Tech),
			"expansion":  ecs.ReadResource(Expansion),
			"chronicle":  ecs.WriteResource(Chronicle),
			"experience": ecs.WriteResource(Experience),
		},
	},
	func(ctx *ecs.SystemContext) error {
		chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
		chronicle := *chronicleCell.Get()
		if len(chronicle.Milestones) >= len(sim.MilestoneSpecs) {
			return nil
		}
		sites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		store := ecs.ResR[*sim.StoreState](ctx.Resources, "storage").Get()
		stock := store.Camp
		for _, warehouse := range store.Warehouses {
			stock = sim.AddStock(stock, warehouse.Stock)
		}
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get()
		expansion := ecs.ResR[*ExpansionState](ctx.Resources, "expansion").Get()
		facts := sim.MilestoneFactsOf(sim.MilestoneFactsInput{
			Seconds:     ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds,
			Sites:       sites,
			Storage:     stock,
			People:      len(*ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers").Get()),
			MealChoices: mealKindsOf(ecs.ResR[*sim.MealPlanState](ctx.Resources, "mealPlan").Get().Choices),
			Deliveries:  chronicle.Deliveries,
			Trades:      chronicle.Trades,
			Festivals:   chronicle.Festivals,
			IncidentAt:  chronicle.IncidentAt,
			Age:         ecs.ResR[*sim.ExperienceRuntime](ctx.Resources, "experience").Get().State.Age,
			TechOwned:   techOwnedOf(tech),
			Parcels:     expansion.Parcels,
		})
		done := map[sim.MilestoneID]bool{}
		for _, entry := range chronicle.Milestones {
			done[entry.ID] = true
		}
		next := chronicle
		experienceCell := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")
		runtime := *experienceCell.Get()
		changed := false
		for _, spec := range sim.MilestoneSpecs {
			if done[spec.ID] || !sim.MilestoneMet(spec, facts) {
				continue
			}
			runtime = sim.GrantExperience(runtime, sites, tech, sim.ExperienceGrant{
				Reason: "milestone",
				Amount: float64(spec.XP),
				Goal:   string(spec.ID),
			})
			next.Milestones = append(next.Milestones, MilestoneEntry{ID: string(spec.ID), At: facts.Seconds})
			done[spec.ID] = true
			changed = true
		}
		if changed {
			experienceCell.Set(&runtime)
			chronicleCell.Set(&next)
		}
		return nil
	})
