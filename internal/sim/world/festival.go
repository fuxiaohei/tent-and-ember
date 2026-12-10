package world

// festival（TS game/world/systems/festival.ts 1:1）：节庆——一年一场（夏 / 秋的 D4）。
// D3 24:00 前在 Town 面板确认，确认即扣账、单向不退；到截止没确认就当不办
//（AGE II 起罚心情、AGE I 只留痕），确认过的 D4 18:00 开席。
//
// ⚠ 暂不进 index.go 调度（行为换代归 ⑩）；功能测试走迷你运行时直跑。

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// ConfirmFestival 是 Town 面板的「确认」：条件不满足就当没点（TS Game/ConfirmFestival）。
var ConfirmFestival = ecs.NewSystem("Game/ConfirmFestival",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":       ecs.ReadResource(Time),
			"grid":       ecs.ReadResource(Grid),
			"experience": ecs.ReadResource(Experience),
			"villagers":  ecs.ReadResource(Villagers),
			"storage":    ecs.WriteResource(Storage),
			"festival":   ecs.WriteResource(Festival),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use[*HostInputState](HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		request := input.ConfirmFestival
		input.ConfirmFestival = nil
		if request == nil || !*request {
			return nil
		}
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		seed := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed
		// 确认对「下一个节」生效：节刚过完的那阵也能提前确认下一年的
		at := sim.NextFestivalAt(now, seed)
		festivalCell := ecs.ResW[*FestivalState](ctx.Resources, "festival")
		state := festivalCell.Get()
		// AGE II 起、截止前、本场没确认过
		if ecs.ResR[*sim.ExperienceRuntime](ctx.Resources, "experience").Get().State.Age < 2 {
			return nil
		}
		if now >= sim.FestivalDeadlineAt(sim.CalendarAt(at).Year, seed) {
			return nil
		}
		if state.ConfirmedFor != nil && *state.ConfirmedFor == at {
			return nil
		}
		// 没人不过节：人头按确认这一刻算；口粮与柴先营地后仓库，金币只出营地
		villagers := *ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers").Get()
		if len(villagers) == 0 {
			return nil
		}
		people := float64(len(villagers))
		costs := []sim.ResourceCost{
			{Kind: "food", Amount: people * sim.FestivalFood},
			{Kind: "wood", Amount: people * sim.FestivalFuel},
		}
		store := ecs.ResW[*sim.StoreState](ctx.Resources, "storage").Get()
		stores := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
		stores = append(stores, store.Camp)
		for _, warehouse := range store.Warehouses {
			stores = append(stores, warehouse.Stock)
		}
		paid, ok := sim.SpendResources(stores, costs)
		if !ok || paid[0].Coin < sim.FestivalCoins {
			return nil
		}
		paid[0].Coin -= sim.FestivalCoins
		warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
		for index, warehouse := range store.Warehouses {
			warehouses[index] = warehouse
			warehouses[index].Stock = paid[index+1]
		}
		ecs.ResW[*sim.StoreState](ctx.Resources, "storage").Set(&sim.StoreState{
			Camp: paid[0], Warehouses: warehouses,
			Past: store.Past, SampledAt: store.SampledAt, Trends: store.Trends,
		})
		next := *state
		next.ConfirmedFor = &at
		festivalCell.Set(&next)
		return nil
	})

// HoldFestival 是到截止记「不办」、到点开席：一场只结一次（TS Game/HoldFestival）。
var HoldFestival = ecs.NewSystem("Game/HoldFestival",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"time":       ecs.ReadResource(Time),
		"grid":       ecs.ReadResource(Grid),
		"sites":      ecs.ReadResource(Sites),
		"tech":       ecs.ReadResource(Tech),
		"villagers":  ecs.WriteResource(Villagers),
		"festival":   ecs.WriteResource(Festival),
		"experience": ecs.WriteResource(Experience),
		"chronicle":  ecs.WriteResource(Chronicle),
	}},
	func(ctx *ecs.SystemContext) error {
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		cal := sim.CalendarAt(now)
		seed := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get().Seed
		at := sim.FestivalAt(cal.Year, seed)
		festivalCell := ecs.ResW[*FestivalState](ctx.Resources, "festival")
		state := festivalCell.Get()
		if state.LastFestivalAt != nil && *state.LastFestivalAt == at {
			return nil
		}
		if now < sim.FestivalDeadlineAt(cal.Year, seed) {
			return nil
		}
		villagersCell := ecs.ResW[*[]sim.Villager](ctx.Resources, "villagers")
		villagers := *villagersCell.Get()
		if state.ConfirmedFor == nil || *state.ConfirmedFor != at {
			// 该办没办：AGE II 起罚心情；AGE I 没有这件事，没人也只留痕
			missed := ecs.ResR[*sim.ExperienceRuntime](ctx.Resources, "experience").Get().State.Age >= 2 &&
				len(villagers) > 0
			next := *state
			next.LastFestivalAt = &at
			if missed {
				shifted := make([]sim.Villager, len(villagers))
				for index, villager := range villagers {
					villager.Mood = clampMood(villager.Mood + sim.FestivalMoodMissed)
					shifted[index] = villager
				}
				villagersCell.Set(&shifted)
				next.LastResult = festivalResultPtr("missed")
			} else {
				next.LastResult = nil
			}
			festivalCell.Set(&next)
			return nil
		}
		if now < at {
			return nil
		}
		// 没人不过节：留痕不补办
		if len(villagers) == 0 {
			next := *state
			next.LastFestivalAt = &at
			next.LastResult = nil
			festivalCell.Set(&next)
			return nil
		}
		// 开席：全镇心情、经验与镇志
		shifted := make([]sim.Villager, len(villagers))
		for index, villager := range villagers {
			villager.Mood = clampMood(villager.Mood + sim.FestivalMood)
			shifted[index] = villager
		}
		villagersCell.Set(&shifted)
		experienceCell := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")
		granted := sim.GrantExperience(*experienceCell.Get(),
			*ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get(),
			ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get(),
			sim.ExperienceGrant{Reason: "festival", Amount: sim.FestivalXP})
		experienceCell.Set(&granted)
		chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
		chronicle := *chronicleCell.Get()
		chronicle.Festivals++
		chronicleCell.Set(&chronicle)
		next := *state
		next.LastFestivalAt = &at
		next.LastResult = festivalResultPtr("grand")
		festivalCell.Set(&next)
		return nil
	})

// clampMood 心情涨跌封顶 0/100（TS shiftMood 的 clamp 段）。
func clampMood(mood float64) float64 {
	if mood < 0 {
		return 0
	}
	if mood > 100 {
		return 100
	}
	return mood
}

// festivalResultPtr 是 LastResult 的三态指针字面量（TS 'grand'|'missed'|null）。
func festivalResultPtr(value string) *string {
	return &value
}
