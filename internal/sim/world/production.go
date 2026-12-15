// production.go（TS game/world/systems/production.ts 1:1）：鱼回补、种植园轮种、
// 伐木 / 采石 / 捕鱼、锯木厂加工、熏鱼坊加工。速率与选格全在 sim 纯函数，
// 系统只做调度与仓储收付。
package world

import (
	"math"
	"slices"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// prodFarmEqual 判种植园状态「换没换对象」。TS advanceFarm / growPlantations 以引用恒等
// 判 `advanced !== next[index]`；Go 值语义降级为值相等（合同 §1）——只影响 plantations
// 资源换不换指针（view 缓存失效频率），不影响任何数值。
//
// 手写值比较在 sim.PlantationFarm.Equal（每帧每园都跑，反射版 1.4µs/次）；
// 注意它**不能**换成 slices.Equal 直接比 Fields——FarmField 带 float 指针。
func prodFarmEqual(a, b sim.PlantationFarm) bool {
	return a.Equal(b)
}

// prodFarmAt 是 TS next.findIndex((farm) => sameCoord(farm.coord, site.coord))。
func prodFarmAt(farms []sim.PlantationFarm, coord sim.TileCoord) int {
	for index, farm := range farms {
		if sim.SameCoord(&farm.Coord, &coord) {
			return index
		}
	}
	return -1
}

// FishRecovery 是鱼回补：每 2 游戏小时 +1 到 cap；年景鱼汛 / 鱼荒改回补步长。
// 数学在 sim 的 RecoverFish，一轮没变化就原样交回、不写资源。
var FishRecovery = ecs.NewSystem("Game/FishRecovery",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"fish": ecs.WriteResource(Fish),
		"grid": ecs.ReadResource(Grid),
		"time": ecs.ReadResource(Time),
	}},
	func(ctx *ecs.SystemContext) error {
		fish := ecs.ResW[*sim.FishMap](ctx.Resources, "fish")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		now := time.Get().Seconds
		rate := 1.0
		if omen, ok := sim.ActiveOmenOf(grid.Get().Seed, now); ok {
			if omen == sim.OmenFishBoom {
				rate = sim.OmenFishBoomRate
			} else if omen == sim.OmenFishFamine {
				rate = sim.OmenFishFamineRate
			}
		}

		stocks := fish.Get()
		next := sim.RecoverFish(stocks, now, rate)
		if next != stocks {
			fish.Set(next)
		}
		return nil
	})

// GrowPlantations 是种植园：建成后把六邻里的空地变成田，轮种、生长、采摘，食物进场地库存。
// 冬天由 AdvanceFarm 把成熟 / 在采的田冻成收获完，未熟的停止生长。
var GrowPlantations = ecs.NewSystem("Game/GrowPlantations",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":       ecs.ReadResource(Sites),
		"tiles":       ecs.ReadResource(Tiles),
		"grid":        ecs.ReadResource(Grid),
		"time":        ecs.ReadResource(Time),
		"caravan":     ecs.ReadResource(Caravan),
		"caravanPost": ecs.ReadResource(CaravanPost),
		"plantations": ecs.WriteResource(Plantations),
		"villagers":   ecs.ReadResource(Villagers),
		"tech":        ecs.ReadResource(Tech),
		"supplies":    ecs.ReadResource(Supplies),
	}},
	func(ctx *ecs.SystemContext) error {
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		plantations := ecs.ResW[*[]sim.PlantationFarm](ctx.Resources, "plantations")
		tiles := ecs.ResR[*sim.TileMap](ctx.Resources, "tiles")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		caravan := ecs.ResR[*sim.CaravanTrip](ctx.Resources, "caravan")
		caravanPost := ecs.ResR[*sim.CaravanPostSpot](ctx.Resources, "caravanPost")
		villagers := ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers")
		techOwned := techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get())
		supplies := ecs.ResR[*sim.SupplyState](ctx.Resources, "supplies").Get()

		now := time.Get().Seconds
		allSites := *sites.Get()
		farms := *plantations.Get()
		allTiles := tiles.Get()
		seed := grid.Get().Seed
		frozen := sim.IsFrozenSeason(sim.CalendarAt(now).Season)
		next := farms
		changed := false
		claimed := map[string]struct{}{}
		for _, farm := range farms {
			for _, coord := range farm.Order {
				claimed[sim.TileKey(coord)] = struct{}{}
			}
		}
		// 商队正在用的落脚格不再给新建的种植园占
		trip := caravan.Get()
		if trip != nil {
			claimed[sim.TileKey(trip.Target)] = struct{}{}
		}
		for _, site := range allSites {
			if site.Building != "plantation" || sim.StageAt(site, now) != "finished" {
				continue
			}
			index := prodFarmAt(next, site.Coord)
			if index >= 0 {
				// 倒春寒生长时间倍率（v0.4.0 farm 的 growTime）
				growTime := 1.0
				if omen, ok := sim.ActiveOmenOf(seed, now); ok && omen == sim.OmenColdSpring {
					growTime = sim.OmenColdSpringGrow
				}
				advanced := sim.AdvanceFarm(next[index], now, seed, frozen, site.Paused, len(site.Workers) > 0,
					sim.SiteEfficiencyOfWithTech(techOwned, sim.PlaceableBuilding(site.Building), site.Workers, *villagers.Get(), now, homeBonusOf(supplies)),
					growTime)
				if !prodFarmEqual(advanced, next[index]) {
					// TS next = next.map(...) 换新数组；值语义下换新切片存新值
					mapped := slices.Clone(next)
					mapped[index] = advanced
					next = mapped
					changed = true
				}
				continue
			}
			// TS resources.caravanPost.get()?.coord ?? null
			var post *sim.TileCoord
			if spot := caravanPost.Get(); spot != nil {
				coord := spot.Coord
				post = &coord
			}
			slots := sim.FarmSlots(site.Coord, allTiles, allSites, claimed, post)
			for _, coord := range slots {
				claimed[sim.TileKey(coord)] = struct{}{}
			}
			// TS createFarm 缺省 crop = DEFAULT_PLANTATION_CROP（新园先种莓果）
			farm := sim.CreateFarm(site.Coord, slots, now, seed, frozen, sim.DefaultPlantationCrop)
			next = append(slices.Clone(next), farm)
			changed = true
		}
		if changed {
			result := next
			plantations.Set(&result)
		}
		return nil
	})

// SetPlantationCrop 是换种植园的作物：玉米要买下 Corn 科技才能选。
//
// 只改这座园以后新种的田 —— 已经种下的田连作物带产量带采摘速度都不动。
var SetPlantationCrop = ecs.NewSystem("Game/SetPlantationCrop",
	ecs.Spec{
		Resources: map[string]ecs.ResourceAccess{
			"plantations": ecs.WriteResource(Plantations),
			"tech":        ecs.ReadResource(Tech),
		},
		Services: map[string]ecs.ServiceAccess{"input": ecs.Use(HostInput)},
	},
	func(ctx *ecs.SystemContext) error {
		input := ecs.ServiceAs[*HostInputState](ctx.Services, "input")
		plantations := ecs.ResW[*[]sim.PlantationFarm](ctx.Resources, "plantations")
		tech := ecs.ResR[*sim.TechState](ctx.Resources, "tech")

		// 消费即清空：不管过没过校验
		request := input.PlantationCrop
		input.PlantationCrop = nil
		if request == nil {
			return nil
		}
		// TS resources.tech.get()?.owned ?? []
		owned := []string{}
		if current := tech.Get(); current != nil {
			owned = current.Owned
		}
		if !slices.Contains(sim.CropChoicesOf(owned), request.Crop) {
			return nil
		}
		farms := *plantations.Get()
		index := prodFarmAt(farms, request.Coord)
		if index < 0 {
			return nil
		}
		if farms[index].Crop == request.Crop {
			return nil
		}
		// TS farms.map((entry, at) => (at === index ? { ...entry, crop: request.crop } : entry))
		mapped := slices.Clone(farms)
		mapped[index].Crop = request.Crop
		result := mapped
		plantations.Set(&result)
		return nil
	})

// GatherResources 是采集：建成的伐木场采林地、采石场采石头、渔场捞湖里的鱼，
// 一格只归一座场子。木石从最近的一格开始，渔场从鱼最多的水格开始（含自己那一格）。
//
// 速率、选格与采完换格都在 sim 的 GatherResource（按建筑查 GatherSpecs）；
// 这里只负责把每座场子的状态接上，变了才写格子表、树石、鱼与采集状态。
var GatherResources = ecs.NewSystem("Game/GatherResources",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":    ecs.ReadResource(Sites),
		"harvests": ecs.WriteResource(Harvests),
		"tiles":    ecs.WriteResource(Tiles),
		"props":    ecs.WriteResource(Props),
		"fish":     ecs.WriteResource(Fish),
		// TS spec 没有 grid：GatherWorld.Frame 是 Go 侧补字段（fish 表用帧内局部键，
		// 见 sim/fish.go），从 Grid 取帧（有意偏差，见交付报告）。
		"grid":      ecs.ReadResource(Grid),
		"time":      ecs.ReadResource(Time),
		"villagers": ecs.ReadResource(Villagers),
		"tech":      ecs.ReadResource(Tech),
		"supplies":  ecs.ReadResource(Supplies),
	}},
	func(ctx *ecs.SystemContext) error {
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		harvests := ecs.ResW[*[]sim.SiteHarvest](ctx.Resources, "harvests")
		tiles := ecs.ResW[*sim.TileMap](ctx.Resources, "tiles")
		props := ecs.ResW[*sim.MapProps](ctx.Resources, "props")
		fish := ecs.ResW[*sim.FishMap](ctx.Resources, "fish")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		villagers := ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers")
		techOwned := techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get())
		supplies := ecs.ResR[*sim.SupplyState](ctx.Resources, "supplies").Get()
		seed := grid.Get().Seed

		allSites := *sites.Get()
		states := *harvests.Get()
		now := time.Get().Seconds
		finished := []sim.BuildSite{}
		for _, site := range allSites {
			if _, ok := sim.GatherSpecs[site.Building]; ok && sim.StageAt(site, now) == "finished" {
				finished = append(finished, site)
			}
		}
		// 还在场上、这一帧不采的状态（升级 / 施工中）：原样留着，场里的存货与进度都不丢
		idle := []sim.SiteHarvest{}
		for _, state := range states {
			inFinished := false
			for _, site := range finished {
				if sim.SameCoord(&site.Coord, &state.Camp) {
					inFinished = true
					break
				}
			}
			if inFinished {
				continue
			}
			for _, site := range allSites {
				if sim.SameCoord(&site.Coord, &state.Camp) {
					idle = append(idle, state)
					break
				}
			}
		}
		if len(finished) == 0 {
			// TS state === states[index] 是引用恒等；SiteHarvest 全可比较，
			// Target / SendAt 指针随拷贝保留，值相等与恒等同结果。
			idleSame := len(idle) == len(states)
			if idleSame {
				for index, state := range idle {
					if state != states[index] {
						idleSame = false
						break
					}
				}
			}
			if !idleSame {
				result := idle
				harvests.Set(&result)
			}
			return nil
		}
		originalTiles := tiles.Get()
		originalProps := props.Get()
		originalFish := fish.Get()
		originalWorld := sim.GatherWorld{
			Tiles:  originalTiles,
			Props:  originalProps,
			Fish:   originalFish,
			Frame:  grid.Get().Frame,
			Frozen: sim.IsFrozenSeason(sim.CalendarAt(now).Season),
		}
		world := originalWorld
		next := append([]sim.SiteHarvest{}, idle...)
		// 这一帧已经归前面几座场子的目标格：一格只归一座场子采
		claimed := map[string]struct{}{}
		for _, site := range finished {
			spec, ok := sim.GatherSpecs[site.Building]
			if !ok {
				continue
			}
			// 暂停 / 没工人：保留采集状态不推进，lastAt 由补人时对齐
			if site.Paused || len(site.Workers) == 0 {
				for _, state := range states {
					if sim.SameCoord(&state.Camp, &site.Coord) {
						next = append(next, state)
						break
					}
				}
				continue
			}
			prev := sim.SiteHarvest{Camp: site.Coord, LastAt: now}
			for _, state := range states {
				if sim.SameCoord(&state.Camp, &site.Coord) {
					prev = state
					break
				}
			}
			// 施工期间不采：采样起点至少从建成那一刻算，别把工期（如伐木场升级）补成产值
			finishedAt := 0.0
			if site.StartedAt != nil {
				finishedAt = *site.StartedAt + sim.TotalGameSecondsOf(site.Building)
			}
			prevLastAt := prev.LastAt
			if finishedAt > prev.LastAt {
				prev.LastAt = finishedAt
			}
			radius, hasRadius := sim.CoverageRadiusOf(site.Building)
			if !hasRadius {
				radius = 0
			}
			// 秋雨压木石：非渔场 ×0.8（v0.4.0 gather 的 gatherRate）
			gatherRate := 1.0
			if omen, ok := sim.ActiveOmenOf(seed, now); ok && omen == sim.OmenAutumnRain && spec.Resource != "fish" {
				gatherRate = sim.OmenAutumnRainGather
			}
			step := sim.GatherResource(prev, spec, world, now, radius, claimed,
				sim.SiteEfficiencyOfWithTech(techOwned, sim.PlaceableBuilding(site.Building), site.Workers, *villagers.Get(), now, homeBonusOf(supplies))*gatherRate)
			harvest := step.Harvest
			// 采石坑凭空挖石：按覆盖里石头地形的格数进场上存货，不扣地形上的石头
			if site.Building == "stone-yard" {
				pit := sim.StonePitGain(originalTiles, site.Coord, radius,
					math.Max(prevLastAt, finishedAt), now, harvest.Stored, sim.MachineryRateOf(techOwned))
				if pit > 0 {
					harvest.Stored += pit
				}
			}
			next = append(next, harvest)
			if harvest.Target != nil {
				claimed[sim.TileKey(*harvest.Target)] = struct{}{}
			}
			world = step.World
		}
		// 一份都没变就什么都不写：暂停时快照照旧交回同一个对象
		sameStates := len(next) == len(states)
		if sameStates {
			for index, state := range next {
				if state != states[index] {
					sameStates = false
					break
				}
			}
		}
		// TS world === originalWorld 是 GatherWorld 包装对象恒等；Go 值语义降级为
		// 三份内层指针全等（包装只在采完一格时换新，而那时必换内层之一）。
		worldSame := world.Tiles == originalWorld.Tiles &&
			world.Props == originalWorld.Props &&
			world.Fish == originalWorld.Fish
		if sameStates && worldSame {
			return nil
		}
		result := next
		harvests.Set(&result)
		if world.Tiles != originalTiles {
			tiles.Set(world.Tiles)
		}
		if world.Props != originalProps {
			props.Set(world.Props)
		}
		if world.Fish != originalFish {
			fish.Set(world.Fish)
		}
		return nil
	})

// ProcessTimber 是锯木厂加工与补料：原料够就按昼夜两档速度出木板（每块吃 2 木）；
// 原料低于门槛就从「拿得出一车」的最近仓储搬一车进来，搬进来的木头当场从资源栏扣掉。
// 暂停 / 没工人停产、不进料，停着的时间照常往前推，不补成产量。
var ProcessTimber = ecs.NewSystem("Game/ProcessTimber",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":     ecs.ReadResource(Sites),
		"sawmills":  ecs.WriteResource(Sawmills),
		"storage":   ecs.WriteResource(Storage),
		"time":      ecs.ReadResource(Time),
		"grid":      ecs.ReadResource(Grid),
		"villagers": ecs.ReadResource(Villagers),
		"tech":      ecs.ReadResource(Tech),
		"supplies":  ecs.ReadResource(Supplies),
	}},
	func(ctx *ecs.SystemContext) error {
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		sawmills := ecs.ResW[*[]sim.SawmillWork](ctx.Resources, "sawmills")
		storage := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		grid := ecs.ResR[*sim.MapShape](ctx.Resources, "grid")
		villagers := ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers")
		techOwned := techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get())
		supplies := ecs.ResR[*sim.SupplyState](ctx.Resources, "supplies").Get()

		now := time.Get().Seconds
		allSites := *sites.Get()
		states := *sawmills.Get()
		mills := []sim.BuildSite{}
		for _, site := range allSites {
			if site.Building == "sawmill" && sim.StageAt(site, now) == "finished" {
				mills = append(mills, site)
			}
		}
		if len(mills) == 0 {
			if len(states) > 0 {
				empty := []sim.SawmillWork{}
				sawmills.Set(&empty)
			}
			return nil
		}
		var campSite *sim.BuildSite
		for index := range allSites {
			if sim.IsCampBuilding(allSites[index].Building) {
				campSite = &allSites[index]
				break
			}
		}
		store := *storage.Get()
		storeChanged := false
		next := []sim.SawmillWork{}
		for _, site := range mills {
			work := sim.SawmillWork{Coord: site.Coord, LastAt: now}
			for _, state := range states {
				if sim.SameCoord(&state.Coord, &site.Coord) {
					work = state
					break
				}
			}
			// 暂停 / 没工人：停产不补料，时间照常往前推
			if site.Paused || len(site.Workers) == 0 {
				if work.LastAt != now {
					work.LastAt = now
				}
				next = append(next, work)
				continue
			}
			// 补料：满仓就是工作停了也不搬，只在开工时补；搬一车进原料仓，资源栏当场扣一车
			if work.Raw < sim.SawmillFetchAt && work.Stored < sim.GatherCapacity {
				source, ok := sim.PickStockSource(site.Coord, prodStoresOf(store, campSite), "wood", sim.SawmillFetchAmount)
				if ok {
					store = prodTakeFromStore(store, campSite, source, "wood", sim.SawmillFetchAmount)
					storeChanged = true
					work.Raw += sim.SawmillFetchAmount
				}
			}
			// 秋雨伐木同压 ×0.8（v0.4.0 timber 的 timberRate，与 gather 共常量）
			timberRate := 1.0
			if omen, ok := sim.ActiveOmenOf(grid.Get().Seed, now); ok && omen == sim.OmenAutumnRain {
				timberRate = sim.OmenAutumnRainGather
			}
			next = append(next, sim.StepTimber(work, now,
				sim.SiteEfficiencyOfWithTech(techOwned, sim.PlaceableBuilding(site.Building), site.Workers, *villagers.Get(), now, homeBonusOf(supplies))*timberRate))
		}
		// TS state === states[index] 是引用恒等；SawmillWork 全可比较，值相等同结果。
		sameStates := len(next) == len(states)
		if sameStates {
			for index, state := range next {
				if state != states[index] {
					sameStates = false
					break
				}
			}
		}
		if !sameStates {
			result := next
			sawmills.Set(&result)
		}
		if storeChanged {
			// TS store !== resources.storage.get()（takeFromStore 一调用就换新对象）
			result := store
			storage.Set(&result)
		}
		return nil
	})

// prodStoresOf 是营地 + 各仓库的库存清单，补料来源从这里挑（TS storesOf）。
func prodStoresOf(store sim.StoreState, campSite *sim.BuildSite) []sim.StockStore {
	stores := []sim.StockStore{}
	if campSite != nil {
		stores = append(stores, sim.StockStore{Coord: campSite.Coord, Stock: store.Camp})
	}
	for _, warehouse := range store.Warehouses {
		stores = append(stores, sim.StockStore{Coord: warehouse.Coord, Stock: warehouse.Stock})
	}
	return stores
}

// prodTakeFromStore 从命中的仓储里扣一种资源一车；营地排在仓库前扣（TS takeFromStore）。
func prodTakeFromStore(store sim.StoreState, campSite *sim.BuildSite, source sim.TileCoord, kind string, amount float64) sim.StoreState {
	fromCamp := campSite != nil && sim.SameCoord(&source, &campSite.Coord)
	out := store
	if fromCamp {
		out.Camp = out.Camp.With(kind, out.Camp.At(kind)-amount)
		return out
	}
	warehouses := make([]sim.WarehouseStore, len(store.Warehouses))
	copy(warehouses, store.Warehouses)
	for index := range warehouses {
		if sim.SameCoord(&warehouses[index].Coord, &source) {
			warehouses[index].Stock = warehouses[index].Stock.With(kind, warehouses[index].Stock.At(kind)-amount)
		}
	}
	out.Warehouses = warehouses
	return out
}

// ProcessSmokehouse 是熏鱼坊加工与补料：鱼 + 木头各 1 出一条熏鱼（昼夜两档速度）；
// 两种原料各自记账，一趟只补一种——低于门槛里存量最低的先补（平手先木后鱼），
// 下一 tick 再判另一种。暂停 / 没工人停产、不进料，停着的时间照常往前推，不补成产量。
var ProcessSmokehouse = ecs.NewSystem("Game/ProcessSmokehouse",
	ecs.Spec{Resources: map[string]ecs.ResourceAccess{
		"sites":       ecs.ReadResource(Sites),
		"smokehouses": ecs.WriteResource(Smokehouses),
		"storage":     ecs.WriteResource(Storage),
		"time":        ecs.ReadResource(Time),
		"villagers":   ecs.ReadResource(Villagers),
		"tech":        ecs.ReadResource(Tech),
		"supplies":    ecs.ReadResource(Supplies),
	}},
	func(ctx *ecs.SystemContext) error {
		time := ecs.ResR[*sim.WorldTime](ctx.Resources, "time")
		sites := ecs.ResR[*[]sim.BuildSite](ctx.Resources, "sites")
		smokehouses := ecs.ResW[*[]sim.SmokehouseWork](ctx.Resources, "smokehouses")
		storage := ecs.ResW[*sim.StoreState](ctx.Resources, "storage")
		villagers := ecs.ResR[*[]sim.Villager](ctx.Resources, "villagers")
		techOwned := techOwnedOf(ecs.ResR[*sim.TechState](ctx.Resources, "tech").Get())
		supplies := ecs.ResR[*sim.SupplyState](ctx.Resources, "supplies").Get()

		now := time.Get().Seconds
		allSites := *sites.Get()
		states := *smokehouses.Get()
		shops := []sim.BuildSite{}
		for _, site := range allSites {
			if site.Building == "smokehouse" && sim.StageAt(site, now) == "finished" {
				shops = append(shops, site)
			}
		}
		if len(shops) == 0 {
			if len(states) > 0 {
				empty := []sim.SmokehouseWork{}
				smokehouses.Set(&empty)
			}
			return nil
		}
		var campSite *sim.BuildSite
		for index := range allSites {
			if sim.IsCampBuilding(allSites[index].Building) {
				campSite = &allSites[index]
				break
			}
		}
		store := *storage.Get()
		storeChanged := false
		next := []sim.SmokehouseWork{}
		for _, site := range shops {
			work := sim.SmokehouseWork{Coord: site.Coord, LastAt: now}
			for _, state := range states {
				if sim.SameCoord(&state.Coord, &site.Coord) {
					work = state
					break
				}
			}
			// 暂停 / 没工人：停产不补料，时间照常往前推
			if site.Paused || len(site.Workers) == 0 {
				if work.LastAt != now {
					work.LastAt = now
				}
				next = append(next, work)
				continue
			}
			// 补料：满仓就是工作停了也不搬；一趟只补一种，先补存量低的那种
			if work.Stored < sim.GatherCapacity {
				stores := prodStoresOf(store, campSite)
				woodSource, woodOK := sim.PickStockSource(site.Coord, stores, "wood", sim.SmokehouseFetchAmount)
				fishSource, fishOK := sim.PickStockSource(site.Coord, stores, "fish", sim.SmokehouseFetchAmount)
				kind, hasKind := sim.PickFetchKind(work, struct{ Wood, Fish bool }{Wood: woodOK, Fish: fishOK})
				if hasKind {
					source := woodSource
					if kind == "fish" {
						source = fishSource
					}
					store = prodTakeFromStore(store, campSite, source, kind, sim.SmokehouseFetchAmount)
					storeChanged = true
					if kind == "wood" {
						work.RawWood = math.Min(sim.SmokehouseRawCapacity, work.RawWood+sim.SmokehouseFetchAmount)
					} else {
						work.RawFish = math.Min(sim.SmokehouseRawCapacity, work.RawFish+sim.SmokehouseFetchAmount)
					}
				}
			}
			next = append(next, sim.StepSmoke(work, now,
				sim.SiteEfficiencyOfWithTech(techOwned, sim.PlaceableBuilding(site.Building), site.Workers, *villagers.Get(), now, homeBonusOf(supplies))))
		}
		// TS state === states[index] 是引用恒等；SmokehouseWork 全可比较，值相等同结果。
		sameStates := len(next) == len(states)
		if sameStates {
			for index, state := range next {
				if state != states[index] {
					sameStates = false
					break
				}
			}
		}
		if !sameStates {
			result := next
			smokehouses.Set(&result)
		}
		if storeChanged {
			// TS store !== resources.storage.get()（takeFromStore 一调用就换新对象）
			result := store
			storage.Set(&result)
		}
		return nil
	})

// techOwnedOf 是 TS tech?.owned ?? [] 的读法。
func techOwnedOf(tech *sim.TechState) []string {
	if tech == nil {
		return []string{}
	}
	return tech.Owned
}

// homeBonusOf 是住址工具架对在岗工人的效率倍率（TS (villager) => homeSupplyBonusOf(supplies.homes, villager.home)）。
func homeBonusOf(supplies *sim.SupplyState) func(sim.Villager) float64 {
	homes := []sim.HomeSupply{}
	if supplies != nil {
		homes = supplies.Homes
	}
	return func(v sim.Villager) float64 { return sim.HomeSupplyBonusOf(homes, v.Home) }
}
