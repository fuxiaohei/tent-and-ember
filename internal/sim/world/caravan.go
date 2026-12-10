package world

// caravan（TS game/world/systems/caravan.ts 1:1）：商队来访——出场时刻一到就把行程建出来
// （年、落脚格、路线一次定死），走完整场再清掉。走到哪一步不在这儿算——那是
// sim/caravan.go 按时刻现算的读数。

import (
	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// UpdateCaravan 是商队来访系统（TS updateCaravan）。
var UpdateCaravan = ecs.NewSystem("Game/UpdateCaravan",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"time":        ecs.ReadResource(Time),
		"grid":        ecs.ReadResource(Grid),
		"tiles":       ecs.ReadResource(Tiles),
		"sites":       ecs.ReadResource(Sites),
		"plantations": ecs.ReadResource(Plantations),
		"caravanPost": ecs.ReadResource(CaravanPost),
		"storage":     ecs.ReadResource(Storage),
		"caravan":     ecs.WriteResource(Caravan),
		"orders":      ecs.WriteResource(Orders),
	}},
	func(ctx *ecs.SystemContext) error {
		timeCell := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		gridCell := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		tilesCell := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles")
		sitesCell := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		plantationsCell := ecs.ResR[*[]sim.PlantationFarm](ctx.Resources, "plantations")
		postCell := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "caravanPost")
		caravanCell := ecs.ResW[*sim.CaravanTrip](ctx.Resources, "caravan")

		now := timeCell.Get().Seconds
		trip := caravanCell.Get()
		// 走完回程（或去年留下的）就清掉：空窗里地图上没有商队，订单也跟着了结（v0.4.0）
		if trip != nil && now >= sim.CaravanEndAt(*trip) {
			caravanCell.Set(nil)
			ordersCell := ecs.ResW[*OrdersState](ctx.Resources, "orders")
			ordersCell.Set(&OrdersState{Orders: []sim.TradeOrder{}, Done: []int{}})
		}
		post := postCell.Get()
		if post == nil {
			return nil
		}
		sites := sitesCell.Get()
		var market *sim.BuildSite
		for i := range *sites {
			if (*sites)[i].Building == "market" {
				market = &(*sites)[i]
				break
			}
		}
		if market == nil {
			return nil
		}
		year := sim.CalendarAt(now).Year
		startAt, hasStart := sim.CaravanStartAt(year, post.PlacedAt)
		if !hasStart || now < startAt {
			return nil
		}
		// 今年的行程建过就不再动：落脚格与路线定死，砍树采石都不改道
		current := caravanCell.Get()
		if current != nil && current.Year == year {
			return nil
		}
		// 田可能长到市场六邻里；二环还可能碰到工地或旗标，都不落脚
		taken := make([]sim.TileCoord, 0)
		for _, farm := range *plantationsCell.Get() {
			taken = append(taken, farm.Order...)
		}
		taken = append(taken, post.Coord)
		target, hasTarget := sim.CaravanRestTileOf(market.Coord, tilesCell.Get(), gridCell.Get().Seed, year, taken, *sites)
		if !hasTarget {
			return nil
		}
		route := sim.ShortestWalk(post.Coord, []sim.TileCoord{target}, tilesCell.Get())
		if len(route) == 0 {
			return nil
		}
		created := sim.CaravanTrip{Year: year, StartAt: startAt, Target: target, Route: route}
		// 已经走完的别再建：过了回程终点还建，清了又建会每帧翻状态
		if now >= sim.CaravanEndAt(created) {
			return nil
		}
		caravanCell.Set(&created)
		// 到场摇订单：按当时的池子（产得出或有货）两两成单，一次定死，走完作废（v0.4.0）
		store := ecs.ResR[*sim.StoreState](ctx.Resources, "storage").Get()
		stock := store.Camp
		for _, warehouse := range store.Warehouses {
			stock = sim.AddStock(stock, warehouse.Stock)
		}
		ordersCell := ecs.ResW[*OrdersState](ctx.Resources, "orders")
		ordersCell.Set(&OrdersState{
			Orders: sim.TradeOrdersOf(sim.OrderPoolOf(sim.TradeSpecs, *sitesCell.Get(), stock, now), sim.TradeSpecs, gridCell.Get().Seed, year),
			Done:   []int{},
		})
		return nil
	})
