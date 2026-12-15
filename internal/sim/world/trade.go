package world

// trade（TS game/world/systems/trade.ts 1:1）：交易——商队在场时把整单资源一次换成金币。
// 清单与价目按「种子 + 年份」现摇（sim/trade.go）；扣货先营地后仓库，金币进营地——
// 价永远比一步的量小，换完仓只会更空。不合法的单（商队不在场 / 余数 / 清单外 / 全零）当没点。

import (
	"math"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// tradeIsWholeLots 是 TS Number.isInteger：NaN / ±Inf / 小数都不是整步数。
func tradeIsWholeLots(lots float64) bool {
	return !math.IsNaN(lots) && !math.IsInf(lots, 0) && lots == math.Trunc(lots)
}

// TradeResources 是交易系统（TS tradeResources）。
var TradeResources = ecs.NewSystem("Game/TradeResources",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":       ecs.ReadResource(Time),
			"grid":       ecs.ReadResource(Grid),
			"caravan":    ecs.ReadResource(Caravan),
			"storage":    ecs.WriteResource(Storage),
			"chronicle":  ecs.WriteResource(Chronicle),
			"experience": ecs.ReadResource(Experience),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use[*HostInputState](HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		timeCell := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		gridCell := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		caravanCell := ecs.ResR[*sim.CaravanTrip](ctx.Resources, "caravan")
		storageCell := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")

		request := input.Trade
		input.Trade = nil // 消费即清空（TS services.input.trade = undefined）
		if request == nil {
			return nil
		}
		// 商队不在场（按钮锁着）不成交：与金币 bubble 同一段（歇脚 ~ 起身离开）
		trip := caravanCell.Get()
		if trip == nil {
			return nil
		}
		visitStage, _, visiting := sim.CaravanVisitAt(timeCell.Get().Seconds, *trip)
		if !visiting || (visitStage != "resting" && visitStage != "camped") {
			return nil
		}
		// 只认本次清单里的整步：清单外的键不看，非整数 / 负数当没点
		age := ecs.ResR[*sim.ExperienceRuntime](ctx.Resources, "experience").Get().State.Age
		offer := sim.TradeOfferOf(sim.TradePoolOf(age), gridCell.Get().Seed, trip.Year,
			sim.MarketRateAt(timeCell.Get().Seconds, gridCell.Get().Seed))
		var costs []sim.ResourceCost
		coins := 0.0
		for _, item := range offer {
			lots := request.Lots[item.Kind] // 缺省 0（TS ?? 0）
			if !tradeIsWholeLots(lots) || lots < 0 {
				return nil
			}
			if lots == 0 {
				continue
			}
			costs = append(costs, sim.ResourceCost{Kind: item.Kind, Amount: lots * item.Lot})
			coins += lots * item.Price
		}
		if len(costs) == 0 {
			return nil
		}
		store := storageCell.Get()
		stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
		stocks = append(stocks, store.Camp)
		for _, warehouse := range store.Warehouses {
			stocks = append(stocks, warehouse.Stock)
		}
		paid, canPay := sim.SpendResources(stocks, costs)
		if !canPay {
			return nil
		}
		camp := paid[0]
		camp.Coin += coins // TS {...camp, coin: camp.coin + coins}：金币进营地
		warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
		for index, warehouse := range store.Warehouses {
			warehouses[index] = warehouse
			warehouses[index].Stock = paid[index+1]
		}
		// 写资源换新指针（合同 §2）：Past / SampledAt / Trends 原样带过去（TS ...store）
		storageCell.Set(&sim.StoreState{
			Camp:       camp,
			Warehouses: warehouses,
			Past:       store.Past,
			SampledAt:  store.SampledAt,
			Trends:     store.Trends,
		})
		// 镇志记一笔成交：次数 + 成交额（v0.4.0）
		chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
		chronicle := *chronicleCell.Get()
		chronicle.Trades++
		chronicle.TradeValue += coins
		chronicleCell.Set(&chronicle)
		return nil
	})

// DeliverOrder 是交割订单：一次把整组货从仓储扣走、一口价金币当场面清——
// 一手交货一手给钱。货不够 / 已交割 / 商队不在场都当没点（TS Game/DeliverOrder）。
//
// ⚠ 暂不进 index.go 调度（行为换代归 ⑩）；功能测试走迷你运行时直跑。
var DeliverOrder = ecs.NewSystem("Game/DeliverOrder",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":       ecs.ReadResource(Time),
			"caravan":    ecs.ReadResource(Caravan),
			"sites":      ecs.ReadResource(Sites),
			"tech":       ecs.ReadResource(Tech),
			"storage":    ecs.WriteResource(Storage),
			"orders":     ecs.WriteResource(Orders),
			"experience": ecs.WriteResource(Experience),
			"chronicle":  ecs.WriteResource(Chronicle),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use[*HostInputState](HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		index := input.DeliverOrder
		input.DeliverOrder = nil
		if index == nil {
			return nil
		}
		trip := ecs.ResR[*sim.CaravanTrip](ctx.Resources, "caravan").Get()
		if trip == nil {
			return nil
		}
		if stage, _, ok := sim.CaravanVisitAt(ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds, *trip); !ok ||
			(stage != "resting" && stage != "camped") {
			return nil
		}
		ordersCell := ecs.ResW[*OrdersState](ctx.Resources, "orders")
		ordersState := ordersCell.Get()
		if *index < 0 || *index >= len(ordersState.Orders) {
			return nil
		}
		for _, done := range ordersState.Done {
			if done == *index {
				return nil
			}
		}
		order := ordersState.Orders[*index]
		costs := make([]sim.ResourceCost, 0, len(order.Items))
		for _, item := range order.Items {
			costs = append(costs, sim.ResourceCost{Kind: item.Kind, Amount: item.Units})
		}
		store := ecs.ResW[*sim.StoreState](ctx.Resources, "storage").Get()
		stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
		stocks = append(stocks, store.Camp)
		for _, warehouse := range store.Warehouses {
			stocks = append(stocks, warehouse.Stock)
		}
		paid, ok := sim.SpendResources(stocks, costs)
		if !ok {
			return nil
		}
		paid[0].Coin += order.Coins
		warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
		for i, warehouse := range store.Warehouses {
			warehouses[i] = warehouse
			warehouses[i].Stock = paid[i+1]
		}
		ecs.ResW[*sim.StoreState](ctx.Resources, "storage").Set(&sim.StoreState{
			Camp: paid[0], Warehouses: warehouses,
			Past: store.Past, SampledAt: store.SampledAt, Trends: store.Trends,
		})
		next := *ordersState
		next.Done = append(append([]int(nil), ordersState.Done...), *index)
		ordersCell.Set(&next)
		chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
		chronicle := *chronicleCell.Get()
		chronicle.Orders++
		chronicleCell.Set(&chronicle)
		// 交割送经验：封顶就丢
		experienceCell := ecs.ResW[*sim.ExperienceRuntime](ctx.Resources, "experience")
		kinds := []string{}
		for _, item := range order.Items {
			kinds = append(kinds, item.Kind)
		}
		granted := sim.GrantExperience(*experienceCell.Get(),
			*ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get(),
			ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get(),
			sim.ExperienceGrant{Reason: "order", Amount: sim.OrderXP, Order: kinds})
		experienceCell.Set(&granted)
		return nil
	})

// BuyResources 是买入：商队在场时用金币换整单基本货。价按「卖价上限 × 2 + 1」定死；
// 金币先营地后仓库扣，货按「营地 → 各仓库」放。金币不够 / 全城放不下整单都当没点，
// 账不动（TS Game/BuyResources）。
//
// ⚠ 暂不进 index.go 调度（行为换代归 ⑩）。
var BuyResources = ecs.NewSystem("Game/BuyResources",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"time":      ecs.ReadResource(Time),
			"caravan":   ecs.ReadResource(Caravan),
			"sites":     ecs.ReadResource(Sites),
			"storage":   ecs.WriteResource(Storage),
			"chronicle": ecs.WriteResource(Chronicle),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use[*HostInputState](HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		request := input.Buy
		input.Buy = nil
		if request == nil {
			return nil
		}
		// 商队不在场不成交：与卖出同一段（歇脚 ~ 起身离开）
		trip := ecs.ResR[*sim.CaravanTrip](ctx.Resources, "caravan").Get()
		if trip == nil {
			return nil
		}
		if stage, _, ok := sim.CaravanVisitAt(ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds, *trip); !ok ||
			(stage != "resting" && stage != "camped") {
			return nil
		}
		// 只认本次清单里的整步：清单外的键不看，非整数 / 负数当没点
		goods := []sim.ResourceCost{}
		coins := 0.0
		for _, item := range sim.BuyOfferOf(sim.TradeSpecs) {
			lots := request.Lots[item.Kind]
			if lots != math.Floor(lots) || lots < 0 {
				return nil
			}
			if lots == 0 {
				continue
			}
			coins += lots * item.Price
			goods = append(goods, sim.ResourceCost{Kind: item.Kind, Amount: lots * item.Lot})
		}
		if len(goods) == 0 {
			return nil
		}
		store := ecs.ResW[*sim.StoreState](ctx.Resources, "storage").Get()
		stocks := make([]sim.ResourceStock, 0, len(store.Warehouses)+1)
		stocks = append(stocks, store.Camp)
		for _, warehouse := range store.Warehouses {
			stocks = append(stocks, warehouse.Stock)
		}
		sites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		capacities := make([]float64, 0, len(store.Warehouses)+1)
		campCapacity := 0.0
		for _, site := range sites {
			if sim.IsCampBuilding(site.Building) {
				if cap, ok := sim.StorageCapacityOf(site.Building); ok {
					campCapacity = cap
				}
				break
			}
		}
		capacities = append(capacities, campCapacity)
		for _, warehouse := range store.Warehouses {
			building := warehouse.Building
			if building == "" {
				building = "warehouse"
			}
			cap, _ := sim.StorageCapacityOf(building)
			capacities = append(capacities, cap)
		}
		// 全城放不下整单就整单拒绝：不静默丢货
		free := 0.0
		for index, stock := range stocks {
			if room := capacities[index] - sim.StorageTotal(stock); room > 0 {
				free += room
			}
		}
		total := 0.0
		for _, item := range goods {
			total += item.Amount
		}
		if total > free {
			return nil
		}
		paid, ok := sim.SpendResources(stocks, []sim.ResourceCost{{Kind: "coin", Amount: coins}})
		if !ok {
			return nil
		}
		dests := paid
		for _, item := range goods {
			left := item.Amount
			for index := 0; index < len(dests) && left > 0; index++ {
				result := sim.StoreResource(dests[index], item.Kind, left, capacities[index])
				dests[index] = result.Stock
				left -= result.Accepted
			}
		}
		warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
		for i, warehouse := range store.Warehouses {
			warehouses[i] = warehouse
			warehouses[i].Stock = dests[i+1]
		}
		ecs.ResW[*sim.StoreState](ctx.Resources, "storage").Set(&sim.StoreState{
			Camp: dests[0], Warehouses: warehouses,
			Past: store.Past, SampledAt: store.SampledAt, Trends: store.Trends,
		})
		chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
		chronicle := *chronicleCell.Get()
		chronicle.TradeValue += coins
		chronicleCell.Set(&chronicle)
		return nil
	})
