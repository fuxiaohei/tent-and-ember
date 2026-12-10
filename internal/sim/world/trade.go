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
			"time":    ecs.ReadResource(Time),
			"grid":    ecs.ReadResource(Grid),
			"caravan": ecs.ReadResource(Caravan),
			"storage": ecs.WriteResource(Storage),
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
		offer := sim.TradeOfferOf(sim.TradeSpecs, gridCell.Get().Seed, trip.Year,
			1) // 加价恒 1：赶集 marketRateAt 是 ⑩ 行为换代开关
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
		return nil
	})
