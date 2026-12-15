package world

// supplies.go（TS game/world/systems/supplies.ts 1:1）：住址工具架与仓库送货。
// 每日 03:00 随机损耗，9:00~18:00 每个整点仓库派车补货；派车当场从仓库扣货并记入驻址架，
// 小车按时刻表逐户停 30 分钟再回仓（只是占位动画）。车没回仓前同一仓库不派下一趟；
// 多仓库按落位顺序依次补缺口。

import (
	"math"
	"slices"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// SettleSupplies 是住址工具架与仓库送货系统（TS Game/SettleSupplies）。
var SettleSupplies = ecs.NewSystem("Game/SettleSupplies",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"grid":       ecs.ReadResource(Grid),
		"tiles":      ecs.ReadResource(Tiles),
		"roads":      ecs.ReadResource(Roads),
		"time":       ecs.ReadResource(Time),
		"sites":      ecs.ReadResource(Sites),
		"storage":    ecs.WriteResource(Storage),
		"supplies":   ecs.WriteResource(Supplies),
		"tech":       ecs.ReadResource(Tech),
		"experience": ecs.ReadResource(Experience),
	}},
	func(ctx *ecs.SystemContext) error {
		now := ecs.ResR[*sim.WorldTime](ctx.Resources, "time").Get().Seconds
		sites := *ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites").Get()
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid").Get()
		suppliesCell := ecs.ResW[*sim.SupplyState](ctx.Resources, "supplies")
		state := suppliesCell.Get()
		// 工具架 AGE III 起开启：AGE I / II 不送货不损耗，存量也清零（加成恒 1.0）
		if ecs.ResR[*sim.ExperienceRuntime](ctx.Resources, "experience").Get().State.Age < 3 {
			hasStock := len(state.Carts) > 0
			if !hasStock {
				for _, home := range state.Homes {
					if sim.HomeSupplyTotal(home) > 0 {
						hasStock = true
						break
					}
				}
			}
			if hasStock {
				homes := make([]sim.HomeSupply, len(state.Homes))
				for i, home := range state.Homes {
					homes[i] = sim.EmptyHomeSupply(home.Coord)
				}
				next := *state
				next.Homes = homes
				next.Carts = []sim.HomeCartTrip{}
				suppliesCell.Set(&next)
			}
			return nil
		}
		stoneRoads := sim.StoneRoadsOf(techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get()))
		homes := state.Homes
		carts := state.Carts
		lastDecayDay := state.LastDecayDay
		lastCheckHour := state.LastCheckHour
		stores := ecs.ResR[*sim.StoreState](ctx.Resources, "storage").Get()
		storageCell := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		storageChanged := false
		homesChanged := false
		cartsChanged := false

		// 1. 收车：回到仓库的趟次移除
		activeCarts := make([]sim.HomeCartTrip, 0, len(carts))
		for _, trip := range carts {
			if trip.BackAt > now {
				activeCarts = append(activeCarts, trip)
			}
		}
		if len(activeCarts) != len(carts) {
			carts = activeCarts
			cartsChanged = true
		}

		// 2. 对齐住址架：建成即登记空架；非居住建筑 / 已不在的条目清掉（升级换格子坐标不变，沿用原架）
		finishedHomes := []sim.BuildSite{}
		for _, site := range sites {
			if sim.IsHomeBuilding(site.Building) && sim.StageAt(site, now) == "finished" {
				finishedHomes = append(finishedHomes, site)
			}
		}
		syncedHomes := make([]sim.HomeSupply, 0, len(finishedHomes))
		for _, site := range finishedHomes {
			found := false
			for _, supply := range homes {
				if sim.SameCoord(&supply.Coord, &site.Coord) {
					syncedHomes = append(syncedHomes, supply)
					found = true
					break
				}
			}
			if !found {
				syncedHomes = append(syncedHomes, sim.EmptyHomeSupply(site.Coord))
			}
		}
		homesSynced := len(syncedHomes) != len(homes)
		if !homesSynced {
			for i := range syncedHomes {
				if syncedHomes[i] != homes[i] {
					homesSynced = true
					break
				}
			}
		}
		if homesSynced {
			homes = syncedHomes
			homesChanged = true
		}

		// 3. 每日 03:00 损耗：按天去重，不足 2 件全损
		day := int(math.Floor(now / float64(sim.DayGameSeconds)))
		if now >= sim.HomeSupplyDecayAt(day) && lastDecayDay < day {
			nextHomes := make([]sim.HomeSupply, len(homes))
			for i, supply := range homes {
				nextHomes[i] = sim.DecayHomeSupply(supply, grid.Seed, day)
			}
			homes = nextHomes
			lastDecayDay = day
			homesChanged = true
		}

		// 4. 9:00~18:00 整点检查（18:00 是当天最后一次，之后休息）
		hourBucket := int(math.Floor(now / 3600))
		clockHour := sim.ClockAt(now).Hours
		if clockHour >= sim.WarehouseDispatchStartHour && clockHour <= sim.WarehouseDispatchEndHour && hourBucket != lastCheckHour {
			lastCheckHour = hourBucket
			tiles := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles").Get()
			roads := *ecs.ResR[*[]sim.RoadLink](ctx.Resources, "roads").Get()
			for _, site := range sites {
				if site.Building != "warehouse" || sim.StageAt(site, now) != "finished" {
					continue
				}
				cartAtWarehouse := false
				for _, trip := range carts {
					if sim.SameCoord(&trip.Warehouse, &site.Coord) {
						cartAtWarehouse = true
						break
					}
				}
				if cartAtWarehouse {
					continue
				}
				warehouseIndex := -1
				for i := range stores.Warehouses {
					if sim.SameCoord(&stores.Warehouses[i].Coord, &site.Coord) {
						warehouseIndex = i
						break
					}
				}
				if warehouseIndex < 0 {
					continue
				}
				warehouse := stores.Warehouses[warehouseIndex]
				remaining := sim.SupplyCounts{
					Plank: warehouse.Stock.Plank,
					Brick: warehouse.Stock.Brick,
					Tools: warehouse.Stock.Tools,
				}
				if remaining.Plank+remaining.Brick+remaining.Tools < 1 {
					continue
				}
				type targetEntry struct {
					supply   sim.HomeSupply
					distance int
				}
				targets := []targetEntry{}
				for _, supply := range homes {
					if sim.HomeSupplyTotal(supply) >= sim.HomeSupplyCapacity {
						continue
					}
					if !sim.WithinDeliveryRadius(site.Coord, supply.Coord) {
						continue
					}
					if len(sim.RouteBetween(site.Coord, supply.Coord, roads, tiles, false)) == 0 {
						continue
					}
					targets = append(targets, targetEntry{
						supply:   supply,
						distance: sim.HexDistance(site.Coord, supply.Coord),
					})
				}
				slices.SortStableFunc(targets, func(a, b targetEntry) int {
					if a.distance != b.distance {
						return a.distance - b.distance
					}
					if a.supply.Coord.Row != b.supply.Coord.Row {
						return a.supply.Coord.Row - b.supply.Coord.Row
					}
					return a.supply.Coord.Col - b.supply.Coord.Col
				})
				if len(targets) == 0 {
					continue
				}
				taken := sim.SupplyCounts{}
				stops := []sim.HomeSupply{}
				for _, target := range targets {
					if remaining.Plank+remaining.Brick+remaining.Tools < 1 {
						break
					}
					result, sent := sim.FillHomeSupply(target.supply, remaining)
					sentTotal := sent.Plank + sent.Brick + sent.Tools
					if sentTotal <= 0 {
						continue
					}
					remaining.Plank -= sent.Plank
					remaining.Brick -= sent.Brick
					remaining.Tools -= sent.Tools
					taken.Plank += sent.Plank
					taken.Brick += sent.Brick
					taken.Tools += sent.Tools
					for i := range homes {
						if sim.SameCoord(&homes[i].Coord, &result.Coord) {
							homes[i] = result
							break
						}
					}
					homesChanged = true
					stops = append(stops, result)
				}
				if len(stops) == 0 {
					continue
				}
				warehouses := make([]sim.WarehouseStore, len(stores.Warehouses))
				copy(warehouses, stores.Warehouses)
				stock := warehouses[warehouseIndex].Stock
				stock.Plank -= taken.Plank
				stock.Brick -= taken.Brick
				stock.Tools -= taken.Tools
				warehouses[warehouseIndex].Stock = stock
				nextStores := *stores
				nextStores.Warehouses = warehouses
				stores = &nextStores
				storageChanged = true

				legs := []sim.HomeCartLegInput{}
				previous := site.Coord
				for _, home := range stops {
					route := sim.RouteBetween(previous, home.Coord, roads, tiles, true)
					travel := sim.RouteTravelSeconds(
						route, previous, home.Coord, roads, sim.CART_EDGE_GAME_SECONDS, stoneRoads,
					)
					legs = append(legs, sim.HomeCartLegInput{
						Coord:         home.Coord,
						Edges:         sim.RouteEdges(route, previous, home.Coord),
						TravelSeconds: &travel,
					})
					previous = home.Coord
				}
				backRoute := sim.RouteBetween(previous, site.Coord, roads, tiles, true)
				returnEdges := sim.RouteEdges(backRoute, previous, site.Coord)
				returnTravel := sim.RouteTravelSeconds(
					backRoute, previous, site.Coord, roads, sim.CART_EDGE_GAME_SECONDS, stoneRoads,
				)
				carts = append(carts, sim.ScheduleHomeCartTrip(site.Coord, legs, returnEdges, now, &returnTravel))
				cartsChanged = true
			}
		}

		if homesChanged || cartsChanged || lastDecayDay != state.LastDecayDay || lastCheckHour != state.LastCheckHour {
			next := *state
			next.Homes = homes
			next.Carts = carts
			next.LastDecayDay = lastDecayDay
			next.LastCheckHour = lastCheckHour
			suppliesCell.Set(&next)
		}
		if storageChanged {
			storageCell.Set(stores)
		}
		return nil
	})
