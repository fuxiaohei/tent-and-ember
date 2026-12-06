// tech.go（TS game/world/systems/tech.ts 1:1）：科技与税收：买下科技扣一次费用、送经验并抬 AGE II 的上限，
// 之后每天 12:00 把税收放进营地。
package world

import (
	"slices"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// BuyTech 是买科技：只认 `TECH_SPECS` 里 `buyable` 的卡，已经买过 / 付不起都当没点。
// 买 Taxation 时把结算起点设成最近的 12:00 —— 当天正午前买，当天就能收到第一笔。
var BuyTech = ecs.NewSystem("Game/BuyTech",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":       ecs.ReadResource(Time),
			"sites":      ecs.ReadResource(Sites),
			"storage":    ecs.WriteResource(Storage),
			"tech":       ecs.WriteResource(Tech),
			"experience": ecs.WriteResource(Experience),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		storage := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		tech := ecs.ResW[*sim.TechState](ctx.Resources, "tech")
		experience := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")

		id := input.BuyTech
		input.BuyTech = nil
		if id == nil {
			return nil
		}
		var spec *sim.TechSpec
		for i := range sim.TechSpecs {
			if sim.TechSpecs[i].ID == *id {
				spec = &sim.TechSpecs[i]
				break
			}
		}
		if spec == nil || !spec.Buyable {
			return nil
		}
		current := tech.Get()
		var owned []string
		if current != nil {
			owned = current.Owned
		}
		if slices.Contains(owned, *id) {
			return nil
		}
		cost := spec.Cost
		store := storage.Get()
		stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
		stocks = append(stocks, store.Camp)
		for _, warehouse := range store.Warehouses {
			stocks = append(stocks, warehouse.Stock)
		}
		paid, ok := sim.SpendResources(stocks, cost)
		if !ok {
			return nil
		}
		next := *store
		next.Camp = paid[0]
		warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
		copy(warehouses, store.Warehouses)
		for i := range warehouses {
			warehouses[i].Stock = paid[i+1]
		}
		next.Warehouses = warehouses
		storage.Set(&next)
		lastTaxAt := 0.0
		if *id == "tax" {
			lastTaxAt = sim.TaxGateAt(time.Get().Seconds)
		} else if current != nil {
			lastTaxAt = current.LastTaxAt
		}
		nextOwned := make([]string, 0, len(owned)+1)
		nextOwned = append(nextOwned, owned...)
		nextOwned = append(nextOwned, *id)
		nextTech := sim.TechState{Owned: nextOwned, LastTaxAt: lastTaxAt}
		tech.Set(&nextTech)
		// 买下送经验，变动排进队列给 toast 报；科技同时是 AGE II 的解锁项，先记进 owned 再算上限
		granted := sim.GrantExperience(*experience.Get(), *sites.Get(), &nextTech,
			sim.ExperienceGrant{Reason: "tech", Amount: sim.ExperienceUnlockGain})
		experience.Set(&granted)
		return nil
	})

// SettleTax 是收税：买过 Taxation 才结算；每跨过一个 12:00 按当期人口结算一天，跨过好几天就累加几天。
// 人数不足 5 人时当天为 0，结算点照样推进。
var SettleTax = ecs.NewSystem("Game/SettleTax",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":      ecs.ReadResource(Time),
			"villagers": ecs.ReadResource(Villagers),
			"storage":   ecs.WriteResource(Storage),
			"tech":      ecs.WriteResource(Tech),
		},
	},
	func(ctx *ecs.SystemContext) error {
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		villagers := ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers")
		storage := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		tech := ecs.ResW[*sim.TechState](ctx.Resources, "tech")

		current := tech.Get()
		if current == nil || !slices.Contains(current.Owned, "tax") {
			return nil
		}
		dueEnd := sim.TaxGateAt(time.Get().Seconds)
		if dueEnd <= current.LastTaxAt {
			return nil
		}
		coinsPerDay := sim.TaxCoinsOf(len(*villagers.Get()))
		lastTaxAt := current.LastTaxAt
		coins := 0
		for at := current.LastTaxAt + sim.DayGameSeconds; at <= dueEnd; at += sim.DayGameSeconds {
			coins += coinsPerDay
			lastTaxAt = at
		}
		next := *current
		next.LastTaxAt = lastTaxAt
		tech.Set(&next)
		if coins <= 0 {
			return nil
		}
		store := storage.Get()
		nextStore := *store
		nextStore.Camp.Coin = store.Camp.Coin + float64(coins)
		storage.Set(&nextStore)
		return nil
	})
