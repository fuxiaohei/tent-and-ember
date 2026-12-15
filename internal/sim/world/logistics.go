// logistics.go（TS game/world/systems/logistics.ts 1:1）：仓储与送货——仓库登记空库存，
// 生产建筑攒够一车就派车往返。三个时刻（出发 / 到仓储 / 回到场里）都记在游戏秒上，
// 画面按同一份时刻插值。
package world

import (
	"math"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// logiCartCandidate 是一户发车候选：哪座场、拉什么、从哪一格出发（TS candidates 条目）。
type logiCartCandidate struct {
	Camp sim.TileCoord
	Kind string
	From sim.TileCoord
	// Load 是这一辆车装多少点：种植园的车比采集场大。
	Load float64
}

// logiMap 是 TS Array.map：每项过一遍 update，交回新切片（TS 每次 map 都换新数组）。
func logiMap[T any](list []T, update func(T) T) []T {
	out := make([]T, len(list))
	for index, item := range list {
		out[index] = update(item)
	}
	return out
}

// logiCapacity 是 TS storageCapacityOf(building) ?? 0。
func logiCapacity(building string) float64 {
	capacity, ok := sim.StorageCapacityOf(building)
	if !ok {
		return 0
	}
	return capacity
}

// logiFindSite 是 TS sites.find((site) => sameCoord(site.coord, coord))。
func logiFindSite(sites []sim.BuildSite, coord sim.TileCoord) *sim.BuildSite {
	for index := range sites {
		if sim.SameCoord(&sites[index].Coord, &coord) {
			return &sites[index]
		}
	}
	return nil
}

// logiCartAt 是 TS nextCarts.some((trip) => sameCoord(trip.camp, coord))：这座场已有车在路上。
func logiCartAt(carts []sim.CartTrip, coord sim.TileCoord) bool {
	for _, trip := range carts {
		if sim.SameCoord(&trip.Camp, &coord) {
			return true
		}
	}
	return false
}

// RegisterWarehouses 是仓库登记：每座落下的仓库在仓储表里留一条空库存，建成后就能收货。
var RegisterWarehouses = ecs.NewSystem("Game/RegisterWarehouses",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":   ecs.ReadResource(Sites),
		"storage": ecs.WriteResource(Storage),
	}},
	func(ctx *ecs.SystemContext) error {
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		storage := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")

		store := storage.Get()
		missing := []sim.BuildSite{}
		for _, site := range *sites.Get() {
			if _, ok := sim.StorageCapacityOf(site.Building); !ok || sim.IsCampBuilding(site.Building) {
				continue
			}
			registered := false
			for _, warehouse := range store.Warehouses {
				if sim.SameCoord(&warehouse.Coord, &site.Coord) {
					registered = true
					break
				}
			}
			if !registered {
				missing = append(missing, site)
			}
		}
		if len(missing) == 0 {
			return nil
		}
		warehouses := make([]sim.WarehouseStore, 0, len(store.Warehouses)+len(missing))
		warehouses = append(warehouses, store.Warehouses...)
		for _, site := range missing {
			warehouses = append(warehouses, sim.WarehouseStore{Coord: site.Coord, Building: site.Building, Stock: sim.EmptyResources})
		}
		next := *store
		next.Warehouses = warehouses
		storage.Set(&next)
		return nil
	})

// DeliverResources 是上交：生产建筑攒够一车就派车去最近的仓储（基础营地或仓库）。
// 三个时刻（出发 / 到仓储 / 回到场里）都记在游戏秒上，画面按同一份时刻插值。
// 发车时先扣场里的存量（记作在途），仓储塞不下的部分在结算那一 tick 退回场里。
var DeliverResources = ecs.NewSystem("Game/DeliverResources",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":       ecs.ReadResource(Sites),
		"harvests":    ecs.WriteResource(Harvests),
		"plantations": ecs.WriteResource(Plantations),
		"sawmills":    ecs.WriteResource(Sawmills),
		"smokehouses": ecs.WriteResource(Smokehouses),
		"brickKilns":  ecs.WriteResource(BrickKilns),
		"workshops":   ecs.WriteResource(Workshops),
		"carts":       ecs.WriteResource(Carts),
		"storage":     ecs.WriteResource(Storage),
		"chronicle":   ecs.WriteResource(Chronicle),
		"roads":       ecs.WriteResource(Roads),
		"tiles":       ecs.ReadResource(Tiles),
		"grid":        ecs.ReadResource(Grid),
		"time":        ecs.ReadResource(Time),
		"tech":        ecs.ReadResource(Tech),
	}},
	func(ctx *ecs.SystemContext) error {
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		harvests := ecs.ResW[*[]sim.SiteHarvest](ctx.Resources, "harvests")
		plantations := ecs.ResW[*[]sim.PlantationFarm](ctx.Resources, "plantations")
		sawmills := ecs.ResW[*[]sim.SawmillWork](ctx.Resources, "sawmills")
		smokehouses := ecs.ResW[*[]sim.SmokehouseWork](ctx.Resources, "smokehouses")
		brickKilns := ecs.ResW[*[]sim.BrickKilnWork](ctx.Resources, "brickKilns")
		workshops := ecs.ResW[*[]sim.WorkshopWork](ctx.Resources, "workshops")
		carts := ecs.ResW[*[]sim.CartTrip](ctx.Resources, "carts")
		storage := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		roads := ecs.ResW[*[]sim.RoadLink](ctx.Resources, "roads")
		tiles := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech")

		now := time.Get().Seconds
		stoneRoads := sim.StoneRoadsOf(techOwnedOf(tech.Get()))
		allSites := *sites.Get()
		store := storage.Get()
		harvestStates := *harvests.Get()
		farmStates := *plantations.Get()
		millStates := *sawmills.Get()
		shopStates := *smokehouses.Get()
		kilnStates := *brickKilns.Get()
		forgeStates := *workshops.Get()
		cartStates := *carts.Get()
		var campSite *sim.BuildSite
		for index := range allSites {
			if sim.IsCampBuilding(allSites[index].Building) {
				campSite = &allSites[index]
				break
			}
		}
		camp := store.Camp
		warehouses := store.Warehouses
		warehousesRebuilt := false // TS warehouses !== store.warehouses（数组引用恒等）；map 必换新数组

		// 把一车放进目的地；交回塞不下的部分（目的地找不到时原样交回）
		deposit := func(dest sim.TileCoord, kind string, amount float64) float64 {
			if campSite != nil && sim.SameCoord(&dest, &campSite.Coord) {
				result := sim.StoreResource(camp, kind, amount, logiCapacity(campSite.Building))
				camp = result.Stock
				return amount - result.Accepted
			}
			index := -1
			for at := range warehouses {
				if sim.SameCoord(&warehouses[at].Coord, &dest) {
					index = at
					break
				}
			}
			if index < 0 {
				return amount
			}
			building := warehouses[index].Building
			if building == "" {
				building = "warehouse"
			}
			result := sim.StoreResource(warehouses[index].Stock, kind, amount, logiCapacity(building))
			mapped := make([]sim.WarehouseStore, len(warehouses))
			copy(mapped, warehouses)
			mapped[index].Stock = result.Stock
			warehouses = mapped
			warehousesRebuilt = true
			return amount - result.Accepted
		}

		nextHarvests := harvestStates
		nextFarms := farmStates
		nextMills := millStates
		nextShops := shopStates
		nextKilns := kilnStates
		nextForges := forgeStates
		nextCarts := []sim.CartTrip{}
		cartsChanged := false
		delivered := 0        // 这一趟到货几车（镇志 deliveries 计数）
		listsRebuilt := false // TS 四张表的 .map() 一起跑：换新数组 ⇒ 一起写回
		for _, trip := range cartStates {
			settled := trip
			if !trip.Delivered && now >= trip.ArriveAt {
				leftover := deposit(trip.Dest, trip.Kind, trip.Load)
				if leftover > 0 {
					// 仓储塞不下：剩下的原样退回这座场里，不丢；可以超过自存上限，等下一车拉走
					nextHarvests = logiMap(nextHarvests, func(state sim.SiteHarvest) sim.SiteHarvest {
						if sim.SameCoord(&state.Camp, &trip.Camp) {
							state.Stored += leftover
						}
						return state
					})
					nextFarms = logiMap(nextFarms, func(state sim.PlantationFarm) sim.PlantationFarm {
						if sim.SameCoord(&state.Coord, &trip.Camp) {
							state.Stored += leftover
						}
						return state
					})
					nextMills = logiMap(nextMills, func(state sim.SawmillWork) sim.SawmillWork {
						if sim.SameCoord(&state.Coord, &trip.Camp) {
							state.Stored += leftover
						}
						return state
					})
					nextShops = logiMap(nextShops, func(state sim.SmokehouseWork) sim.SmokehouseWork {
						if sim.SameCoord(&state.Coord, &trip.Camp) {
							state.Stored += leftover
						}
						return state
					})
					nextKilns = logiMap(nextKilns, func(state sim.BrickKilnWork) sim.BrickKilnWork {
						if sim.SameCoord(&state.Coord, &trip.Camp) {
							state.Stored += leftover
						}
						return state
					})
					nextForges = logiMap(nextForges, func(state sim.WorkshopWork) sim.WorkshopWork {
						if sim.SameCoord(&state.Coord, &trip.Camp) {
							state.Stored += leftover
						}
						return state
					})
					listsRebuilt = true
				}
				settled.Delivered = true
				cartsChanged = true
				delivered++
			}
			if now < settled.BackAt {
				nextCarts = append(nextCarts, settled)
			} else {
				cartsChanged = true
			}
		}

		// 收货候选：建成的营地与仓库，营地在前、仓库按建造先后
		options := []sim.StoreOption{}
		for _, site := range allSites {
			if sim.StageAt(site, now) != "finished" {
				continue
			}
			capacity, ok := sim.StorageCapacityOf(site.Building)
			if !ok {
				continue
			}
			stock := sim.ResourceStock{}
			found := false
			if sim.IsCampBuilding(site.Building) {
				stock, found = camp, true
			} else {
				for _, warehouse := range warehouses {
					if sim.SameCoord(&warehouse.Coord, &site.Coord) {
						stock, found = warehouse.Stock, true
						break
					}
				}
			}
			if !found {
				continue
			}
			options = append(options, sim.StoreOption{Coord: site.Coord, Capacity: capacity, Total: sim.StorageTotal(stock)})
		}

		mapSeed := grid.Get().Seed
		hours := sim.ClockAt(now).Hours
		if len(options) > 0 {
			allRoads := *roads.Get()
			roadsBefore := *roads.Get()
			allTiles := tiles.Get()
			// 发车候选：两族混在一起按随机序先到先得；空位把在途车的货预留掉，
			// 发车那一刻就扣、到货只是转成实账，多座场不会盯上同一格空位
			candidates := []logiCartCandidate{}
			for _, harvest := range nextHarvests {
				site := logiFindSite(allSites, harvest.Camp)
				if site == nil {
					continue
				}
				spec, ok := sim.GatherSpecs[site.Building]
				if !ok {
					continue
				}
				// 暂停 / 没工人 / 不在工作时段：不再发新车；已经在路上的照常送完
				if site.Paused || len(site.Workers) == 0 {
					continue
				}
				if !sim.IsWorkHour(hours, sim.WorkHoursOf(site.Building)) {
					continue
				}
				// 发车门槛在一车..一车+2 里随机挑；旧档 sendAt 按最大车容量抬回来
				load := sim.CartLoadOf(site.Building)
				sendAt := load
				if harvest.SendAt != nil {
					sendAt = math.Max(*harvest.SendAt, load)
				}
				if harvest.Stored < sendAt {
					continue
				}
				if logiCartAt(nextCarts, harvest.Camp) {
					continue
				}
				// 渔场立在水上：运距按岸边那格算
				candidates = append(candidates, logiCartCandidate{
					Camp: harvest.Camp,
					Kind: spec.Resource,
					From: sim.AccessTileOf(harvest.Camp, site.Building, allTiles),
					Load: load,
				})
			}
			for _, farm := range nextFarms {
				site := logiFindSite(allSites, farm.Coord)
				if site == nil || site.Paused || len(site.Workers) == 0 {
					continue
				}
				if !sim.IsWorkHour(hours, sim.WorkHoursOf(site.Building)) {
					continue
				}
				load := sim.CartLoadOf(site.Building)
				// 旧档 sendAt 按 10 点存，按现在的车容量抬回来（种植园 20）
				sendAt := load
				if farm.SendAt != nil {
					sendAt = math.Max(*farm.SendAt, load)
				}
				if farm.Stored < sendAt {
					continue
				}
				if logiCartAt(nextCarts, farm.Coord) {
					continue
				}
				candidates = append(candidates, logiCartCandidate{
					Camp: farm.Coord,
					Kind: "food",
					From: sim.AccessTileOf(farm.Coord, "plantation", allTiles),
					Load: load,
				})
			}
			for _, mill := range nextMills {
				site := logiFindSite(allSites, mill.Coord)
				if site == nil || site.Paused || len(site.Workers) == 0 {
					continue
				}
				if !sim.IsWorkHour(hours, sim.WorkHoursOf(site.Building)) {
					continue
				}
				load := sim.CartLoadOf(site.Building)
				// 旧档 sendAt 按 10 点存，按现在的车容量抬回来（种植园 20）
				sendAt := load
				if mill.SendAt != nil {
					sendAt = math.Max(*mill.SendAt, load)
				}
				if mill.Stored < sendAt {
					continue
				}
				if logiCartAt(nextCarts, mill.Coord) {
					continue
				}
				candidates = append(candidates, logiCartCandidate{
					Camp: mill.Coord,
					Kind: "plank",
					From: sim.AccessTileOf(mill.Coord, "sawmill", allTiles),
					Load: load,
				})
			}
			for _, shop := range nextShops {
				site := logiFindSite(allSites, shop.Coord)
				if site == nil || site.Paused || len(site.Workers) == 0 {
					continue
				}
				if !sim.IsWorkHour(hours, sim.WorkHoursOf(site.Building)) {
					continue
				}
				load := sim.CartLoadOf(site.Building)
				// 旧档 sendAt 按 10 点存，按现在的车容量抬回来（种植园 20）
				sendAt := load
				if shop.SendAt != nil {
					sendAt = math.Max(*shop.SendAt, load)
				}
				if shop.Stored < sendAt {
					continue
				}
				if logiCartAt(nextCarts, shop.Coord) {
					continue
				}
				candidates = append(candidates, logiCartCandidate{
					Camp: shop.Coord,
					Kind: "smoked-fish",
					From: sim.AccessTileOf(shop.Coord, "smokehouse", allTiles),
					Load: load,
				})
			}
			for _, kiln := range nextKilns {
				site := logiFindSite(allSites, kiln.Coord)
				if site == nil || site.Paused || len(site.Workers) == 0 {
					continue
				}
				if !sim.IsWorkHour(hours, sim.WorkHoursOf(site.Building)) {
					continue
				}
				load := sim.CartLoadOf(site.Building)
				// 旧档 sendAt 按 10 点存，按现在的车容量抬回来（种植园 20）
				sendAt := load
				if kiln.SendAt != nil {
					sendAt = math.Max(*kiln.SendAt, load)
				}
				if kiln.Stored < sendAt {
					continue
				}
				if logiCartAt(nextCarts, kiln.Coord) {
					continue
				}
				candidates = append(candidates, logiCartCandidate{
					Camp: kiln.Coord,
					Kind: "brick",
					From: sim.AccessTileOf(kiln.Coord, "brick-kiln", allTiles),
					Load: load,
				})
			}
			for _, forge := range nextForges {
				site := logiFindSite(allSites, forge.Coord)
				if site == nil || site.Paused || len(site.Workers) == 0 {
					continue
				}
				if !sim.IsWorkHour(hours, sim.WorkHoursOf(site.Building)) {
					continue
				}
				load := sim.CartLoadOf(site.Building)
				// 旧档 sendAt 按 10 点存，按现在的车容量抬回来（种植园 20）
				sendAt := load
				if forge.SendAt != nil {
					sendAt = math.Max(*forge.SendAt, load)
				}
				if forge.Stored < sendAt {
					continue
				}
				if logiCartAt(nextCarts, forge.Coord) {
					continue
				}
				candidates = append(candidates, logiCartCandidate{
					Camp: forge.Coord,
					Kind: "tools",
					From: sim.AccessTileOf(forge.Coord, "workshop", allTiles),
					Load: load,
				})
			}
			for _, candidate := range sim.CartQueueOrder(mapSeed, now, candidates) {
				dest, ok := sim.PickStoreForCart(sim.StoreOptionsWithInFlight(options, nextCarts), candidate.Load, func(to sim.TileCoord) int {
					route := sim.RouteBetween(candidate.From, to, allRoads, allTiles, false)
					return sim.RouteEdges(route, candidate.From, to)
				})
				if !ok {
					continue
				}
				// 这一次跑的路明显绕就顺带踩一段近道：本趟行程也跟着变短；近道超过 10 段就不铺
				shortcut := sim.ShortcutOf(candidate.From, dest.Coord, allRoads, allTiles, sim.ROAD_SHORTCUT_MAX_LENGTH)
				if len(shortcut) > 1 {
					allRoads = sim.WithLinks(allRoads, shortcut)
				}
				route := sim.RouteBetween(candidate.From, dest.Coord, allRoads, allTiles, false)
				edges := sim.RouteEdges(route, candidate.From, dest.Coord)
				travel := sim.RouteTravelSeconds(
					route,
					candidate.From,
					dest.Coord,
					allRoads,
					sim.CART_EDGE_GAME_SECONDS,
					stoneRoads,
				)
				nextCarts = append(nextCarts, sim.StartCartTrip(
					candidate.Camp, dest.Coord, candidate.Kind, candidate.Load, now, edges, travel,
				))
				// 场里扣一车、重抽下一车门槛（两族同构，按坐标各归各）
				nextHarvests = logiMap(nextHarvests, func(state sim.SiteHarvest) sim.SiteHarvest {
					if sim.SameCoord(&state.Camp, &candidate.Camp) {
						state.Stored -= candidate.Load
						sendAt := sim.CartDepartThreshold(mapSeed, now, candidate.Camp, candidate.Load)
						state.SendAt = &sendAt
					}
					return state
				})
				nextFarms = logiMap(nextFarms, func(state sim.PlantationFarm) sim.PlantationFarm {
					if sim.SameCoord(&state.Coord, &candidate.Camp) {
						state.Stored -= candidate.Load
						sendAt := sim.CartDepartThreshold(mapSeed, now, candidate.Camp, candidate.Load)
						state.SendAt = &sendAt
					}
					return state
				})
				nextMills = logiMap(nextMills, func(state sim.SawmillWork) sim.SawmillWork {
					if sim.SameCoord(&state.Coord, &candidate.Camp) {
						state.Stored -= candidate.Load
						sendAt := sim.CartDepartThreshold(mapSeed, now, candidate.Camp, candidate.Load)
						state.SendAt = &sendAt
					}
					return state
				})
				nextShops = logiMap(nextShops, func(state sim.SmokehouseWork) sim.SmokehouseWork {
					if sim.SameCoord(&state.Coord, &candidate.Camp) {
						state.Stored -= candidate.Load
						sendAt := sim.CartDepartThreshold(mapSeed, now, candidate.Camp, candidate.Load)
						state.SendAt = &sendAt
					}
					return state
				})
				nextKilns = logiMap(nextKilns, func(state sim.BrickKilnWork) sim.BrickKilnWork {
					if sim.SameCoord(&state.Coord, &candidate.Camp) {
						state.Stored -= candidate.Load
						sendAt := sim.CartDepartThreshold(mapSeed, now, candidate.Camp, candidate.Load)
						state.SendAt = &sendAt
					}
					return state
				})
				nextForges = logiMap(nextForges, func(state sim.WorkshopWork) sim.WorkshopWork {
					if sim.SameCoord(&state.Coord, &candidate.Camp) {
						state.Stored -= candidate.Load
						sendAt := sim.CartDepartThreshold(mapSeed, now, candidate.Camp, candidate.Load)
						state.SendAt = &sendAt
					}
					return state
				})
				listsRebuilt = true
				cartsChanged = true
			}
			if len(allRoads) != len(roadsBefore) {
				result := allRoads
				roads.Set(&result)
			}
		}

		if cartsChanged {
			result := nextCarts
			carts.Set(&result)
		}
		if delivered > 0 {
			chronicleCell := ecs.ResW[*ChronicleState](ctx.Resources, "chronicle")
			chronicle := *chronicleCell.Get()
			chronicle.Deliveries += delivered
			chronicleCell.Set(&chronicle)
		}
		if listsRebuilt {
			resultHarvests := nextHarvests
			harvests.Set(&resultHarvests)
			resultFarms := nextFarms
			plantations.Set(&resultFarms)
			resultMills := nextMills
			sawmills.Set(&resultMills)
			resultShops := nextShops
			smokehouses.Set(&resultShops)
			resultKilns := nextKilns
			brickKilns.Set(&resultKilns)
			resultForges := nextForges
			workshops.Set(&resultForges)
		}
		// TS camp !== store.camp || warehouses !== store.warehouses
		if camp != store.Camp || warehousesRebuilt {
			storage.Set(&sim.StoreState{
				Camp:       camp,
				Warehouses: warehouses,
				Trends:     store.Trends,
			})
		}
		return nil
	})
