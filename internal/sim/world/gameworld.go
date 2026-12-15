// gameworld.go（TS game/world/gameWorld.ts 1:1）：游戏世界——一台 Runtime + 宿主输入 + 只读快照。
// 页面只跟三样打交道：Input 往字段里填、Tick 每帧跑一次、View 读快照。世界不认识 three / DOM。
package world

import (
	"math"
	"slices"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// noVillagers / noSpots 是空名单 / 空位表：交回同一份，场景层按引用比较（TS NO_VILLAGERS / NO_SPOTS）。
var (
	noVillagers = []sim.Villager{}
	noSpots     = []sim.HomeSpotRing{}
)

// HarvestView 是一座生产建筑的采集读值：采的是什么、目标格、还剩多少、场里存了多少。
type HarvestView struct {
	Camp sim.TileCoord
	// Resource 是采出来的资源：木头 / 石头（界面按它选图标）。
	Resource string
	Target   *sim.TileCoord
	// Remaining 是目标格还剩多少点（向下取整）。
	Remaining float64
	// Stored 是场里存了多少点，带小数。
	Stored   float64
	Capacity float64
	Full     bool
	// Exhausted 是这一带已经采空了：木 / 石不会再生，挑不到目标就是没得采（渔场会回补，恒为 false）。
	Exhausted bool
}

func resValue[T any](runtime *ecs.Runtime, descriptor *ecs.Resource[T]) T {
	value, ok := ecs.ResValue(runtime, descriptor)
	if !ok {
		panic("[game] " + descriptor.ID + " 资源没注册")
	}
	return value
}

// orEmpty 是 TS `x ?? []`：nil 切片（JSON 缺省）补成空表。
func orEmpty[T any](items []T) []T {
	if items == nil {
		return []T{}
	}
	return items
}

// defaultResourceStock 是开局仓储（TS DEFAULT_RESOURCES，数值取自 sim 的表）。
func defaultResourceStock() sim.ResourceStock {
	stock := sim.ResourceStock{}
	for kind, amount := range sim.DefaultResources {
		stock = stock.With(kind, float64(amount))
	}
	return stock
}

// flatIfMissing 是 TS `{ ...FLAT_TRENDS, ...saved.storage.trends }` 的 Go 等价：
// 缺键 / 旧结构趋势一律平起步（新档 11 项字符串原样读）。
func flatIfMissing(trends sim.TrendStates) sim.TrendStates {
	out := sim.FlatTrends
	for _, kind := range sim.ResourceKinds {
		if value := trends.At(kind); value != "" {
			out = out.With(kind, value)
		}
	}
	return out
}

// scopeOf 把已解锁格（MapShape.Cells）编成坐标键表：存档只留这些格。
func scopeOf(grid *sim.MapShape) map[string]bool {
	scope := map[string]bool{}
	for _, cell := range grid.Cells {
		scope[sim.TileKey(cell)] = true
	}
	return scope
}

// clearedKeys 是采掉元素的格：和种子底表对差，帧内局部键（TS clearedKeys）。
func (w *GameWorld) clearedKeys() []int32 {
	grid := resValue(w.runtime, Grid)
	current := resValue(w.runtime, Tiles)
	cleared := make([]int32, 0, len(grid.Cells))
	for _, cell := range grid.Cells {
		base, baseOK := w.baseTiles.Get(cell)
		now, nowOK := current.Get(cell)
		if baseOK && base.Element != "" && (!nowOK || now.Element == "") {
			cleared = append(cleared, sim.LocalKey(grid.Frame, cell.Col, cell.Row))
		}
	}
	return cleared
}

// caravanPostValueOf 是运行时出现点 → 存档形状（新档 {coord,placedAt}；没旗标 nil ⇔ TS null）。
func caravanPostValueOf(post *sim.CaravanPostSpot) *sim.CaravanPostValue {
	if post == nil {
		return nil
	}
	return &sim.CaravanPostValue{Spot: post}
}

// terrainProfileOf 地形档 → 构成参数：认不出按标准档（TS terrainKindOf 同款归一）。
func terrainProfileOf(kind sim.TerrainKind) sim.TerrainProfile {
	if !sim.IsTerrainKind(kind) {
		kind = sim.DefaultTerrain
	}
	return sim.TerrainProfiles[kind]
}

// CreateGameWorld 创建游戏世界（TS createGameWorld 全量，含旧档兼容逻辑）。
func CreateGameWorld(options GameWorldOptions) *GameWorld {
	input := &HostInputState{RealSeconds: 0}
	saved := options.Save

	name := options.Name
	if saved != nil {
		name = saved.Name
	}

	// shapeMap(frame, saved?.seed ?? options.seed)：都缺省时用默认种子。
	seed := uint32(sim.DefaultSeed)
	if saved != nil {
		seed = saved.Seed
	} else if options.Seed != nil {
		seed = *options.Seed
	}
	// 地形档：存档优先（认不出回标准），新局看 options.Terrain（TS terrainKindOf 归一）。
	terrainKind := options.Terrain
	if saved != nil && saved.Terrain != nil {
		terrainKind = *saved.Terrain
	}
	if !sim.IsTerrainKind(terrainKind) {
		terrainKind = sim.DefaultTerrain
	}
	direction := sim.ExpansionOf(seed)
	if saved != nil && saved.Expansion != nil {
		direction = *saved.Expansion
	}
	parcels := []int{0}
	if saved != nil && saved.Parcels != nil {
		parcels = append([]int(nil), (*saved.Parcels)...)
	}
	geometry := sim.ParcelGeometryOf(seed, direction)
	// 四块地开局一次算好（块 0 仍在本地帧合成，主岛逐格不变）：解锁只翻开关、不重算。
	land := sim.BuildParcelLand(sim.ParcelLandOptions{
		Seed:      seed,
		Direction: direction,
		Owned:     geometry.Order,
		Terrain:   terrainKind,
	})
	owned := sim.ParcelCells(geometry, parcels)
	grid := sim.ParcelShape(seed, owned)
	// 种子生成的格子底表：存档的 cleared 与它对差。
	baseTiles := land.Tiles
	liveTiles := land.Tiles
	if saved != nil {
		clearedFrame := sim.GridFrame
		if saved.Frame != nil {
			clearedFrame = *saved.Frame
		}
		for _, key := range saved.Cleared {
			liveTiles = liveTiles.WithoutElement(sim.DecodeLocalKey(clearedFrame, key))
		}
	}
	tiles := sim.ScopedTiles(sim.GlobalFrame, owned, liveTiles)

	var props sim.MapProps
	if saved == nil {
		props = land.Props
	} else {
		savedParcels := []int{0}
		if saved.Parcels != nil {
			savedParcels = *saved.Parcels
		}
		savedScope := sim.ParcelCells(geometry, savedParcels)
		props = sim.MapProps{
			Trees:    append([]sim.TreePlacement{}, saved.Props.Trees...),
			Rocks:    append([]sim.RockPlacement{}, saved.Props.Rocks...),
			Deposits: append([]sim.DepositPlacement{}, saved.Props.Deposits...),
		}
		for _, tree := range land.Props.Trees {
			if !savedScope.Contains(sim.LocalKey(sim.GlobalFrame, tree.Col, tree.Row)) {
				props.Trees = append(props.Trees, tree)
			}
		}
		for _, rock := range land.Props.Rocks {
			if !savedScope.Contains(sim.LocalKey(sim.GlobalFrame, rock.Col, rock.Row)) {
				props.Rocks = append(props.Rocks, rock)
			}
		}
		for _, deposit := range land.Props.Deposits {
			if !savedScope.Contains(sim.LocalKey(sim.GlobalFrame, deposit.Col, deposit.Row)) {
				props.Deposits = append(props.Deposits, deposit)
			}
		}
	}

	var fish *sim.FishMap
	if saved == nil {
		fish = land.Fish
	} else {
		fish = sim.MergeFishEntries(land.Fish, sim.GlobalFrame, saved.Fish)
	}

	startSeconds := options.StartSeconds
	if saved != nil {
		startSeconds = saved.Seconds
	}

	// 载入的工地：暂停是后加的字段，旧档没有它，按未暂停读（Go bool 零值即 false）。
	restoredSites := []sim.BuildSite{}
	if saved != nil {
		restoredSites = orEmpty(slices.Clone(saved.Sites))
	}
	var savedSupplies *sim.SupplyState
	if saved != nil {
		savedSupplies = saved.Supplies
	}
	finishedHomes := []sim.TileCoord{}
	for _, site := range restoredSites {
		if sim.IsHomeBuilding(site.Building) && sim.StageAt(site, startSeconds) == "finished" {
			finishedHomes = append(finishedHomes, site.Coord)
		}
	}
	suppliesState := sim.RestoreSupplyState(savedSupplies, finishedHomes, startSeconds)
	var restoredMarket *sim.TileCoord
	for i := range restoredSites {
		if restoredSites[i].Building == "market" {
			coord := restoredSites[i].Coord
			restoredMarket = &coord
			break
		}
	}
	// 载入的种植园：作物是 0.2.13-1 加的字段，旧档没有它，按莓果读
	//（园与田的 crop 都补；TS createGameWorld 的 restoredPlantations 归一）。
	restoredPlantations := []sim.PlantationFarm{}
	if saved != nil {
		restoredPlantations = sim.RestoreSavedPlantations(orEmpty(saved.Plantations))
	}
	restoredFields := []sim.TileCoord{}
	for _, farm := range restoredPlantations {
		restoredFields = append(restoredFields, farm.Order...)
	}

	// 出现点记录：0.2.7-2 的旧档只有格子，补一个落成时刻；
	// 没带、或档里的格子走不到市场，照规则给有市场的档重挑一个。
	var restoredPost *sim.CaravanPostSpot
	if saved != nil && saved.CaravanPost != nil {
		savedPost := *saved.CaravanPost
		switch {
		case savedPost.Spot != nil:
			restoredPost = savedPost.Spot
		case savedPost.Legacy != nil:
			restoredPost = &sim.CaravanPostSpot{Coord: *savedPost.Legacy, PlacedAt: startSeconds}
		}
	}
	if restoredMarket != nil {
		reachable := restoredPost != nil &&
			len(sim.ShortestWalk(restoredPost.Coord, []sim.TileCoord{*restoredMarket}, tiles)) > 0
		if !reachable {
			if picked, ok := sim.CaravanPostOf(grid.Cells, tiles, restoredSites, *restoredMarket, restoredFields); ok {
				placedAt := startSeconds
				if restoredPost != nil {
					placedAt = restoredPost.PlacedAt
				}
				restoredPost = &sim.CaravanPostSpot{Coord: picked, PlacedAt: placedAt}
			}
		}
	}

	// 科技：新档直接读；0.2.10-2 的旧档只有 tax，读成已买 Taxation。
	var restoredTech *sim.TechState
	if saved != nil {
		if saved.Tech != nil {
			restoredTech = saved.Tech
		} else if saved.Tax != nil {
			restoredTech = &sim.TechState{Owned: []string{"tax"}, LastTaxAt: saved.Tax.LastTaxAt}
		}
	}

	// 老档的出现点还没通路：补一条直通市场的（已经通了 roadTo 交回空，旧路段不动）。
	restoredRoads := []sim.RoadLink{}
	if saved != nil {
		restoredRoads = orEmpty(saved.Roads)
	}
	if restoredPost != nil && restoredMarket != nil {
		path := sim.RoadTo(restoredPost.Coord, sim.RoadNetwork{
			Roads: []sim.RoadLink{},
			Sites: []sim.TileCoord{*restoredMarket},
		}, tiles)
		restoredRoads = sim.WithLinks(restoredRoads, path)
	}

	lastMealAt := math.Floor(startSeconds/sim.VillagerMealSettleGameSeconds) *
		sim.VillagerMealSettleGameSeconds

	// Storage：新局两份都给开局仓储；旧档存量缺的资源键补 0（Go 缺键解码即零值）、
	// 趋势快照是后加的补一份平的。
	var store *sim.StoreState
	if saved == nil {
		base := defaultResourceStock()
		if options.Resources != nil {
			base = *options.Resources
		}
		store = &sim.StoreState{
			Camp:       base,
			Warehouses: []sim.WarehouseStore{},
			Trends:     sim.FlatTrends,
		}
	} else {
		warehouses := make([]sim.WarehouseStore, len(saved.Storage.Warehouses))
		copy(warehouses, saved.Storage.Warehouses)
		for i := range warehouses {
			if warehouses[i].Building == "" {
				warehouses[i].Building = "warehouse"
			}
		}
		store = &sim.StoreState{
			Camp:       saved.Storage.Camp,
			Warehouses: warehouses,
			Trends:     flatIfMissing(saved.Storage.Trends),
		}
	}

	// 口粮选择是后加的：旧档按默认（食物 + 鱼）读；非法值 / 空数组也回到默认。
	mealChoices := []string{}
	if saved != nil && saved.MealChoices != nil {
		mealChoices = *saved.MealChoices
	}
	mealPlan := &sim.MealPlanState{Choices: sim.NormalizeMealChoices(mealChoices)}

	var consumption *sim.ConsumptionState
	if saved == nil {
		consumption = &sim.ConsumptionState{
			LastMealAt: lastMealAt,
			Last:       sim.ConsumptionLast{MealTally: sim.EmptyMealTally, At: lastMealAt},
		}
	} else {
		consumption = &sim.ConsumptionState{
			LastMealAt: saved.Consumption.LastMealAt,
			Last:       saved.Consumption.Last,
		}
	}

	villagers := noVillagers
	if saved != nil && saved.Villagers != nil {
		villagers = saved.Villagers
	}

	// 植树是后加的：旧档没有这一项，按还没开始长读。
	plantings := []sim.PlantingWork{}
	if saved != nil && saved.Plantings != nil {
		plantings = *saved.Plantings
	}

	// 熏鱼坊是后加的：旧档没带按空表读；条目里缺的原料字段按 0 补（Go float64 零值即 0）。
	smokehouses := []sim.SmokehouseWork{}
	if saved != nil && saved.Smokehouses != nil {
		smokehouses = orEmpty(*saved.Smokehouses)
	}
	brickKilns := []sim.BrickKilnWork{}
	if saved != nil && saved.BrickKilns != nil {
		brickKilns = orEmpty(*saved.BrickKilns)
	}
	workshops := []sim.WorkshopWork{}
	if saved != nil && saved.Workshops != nil {
		workshops = orEmpty(*saved.Workshops)
	}
	sawmills := []sim.SawmillWork{}
	if saved != nil && saved.Sawmills != nil {
		sawmills = orEmpty(*saved.Sawmills)
	}
	harvests := []sim.SiteHarvest{}
	if saved != nil {
		harvests = orEmpty(saved.Harvests)
	}
	carts := []sim.CartTrip{}
	if saved != nil {
		carts = orEmpty(saved.Carts)
	}

	// 经验是后加的：旧档没有它，按初始态读，不往回补数；变动队列不入档。
	// age 是后补字段：缺省读回 AGE I（Go 零值 0 ⇔ TS 缺键）。
	experienceState := sim.InitialExperience(startSeconds)
	if saved != nil && saved.Experience != nil {
		experienceState = *saved.Experience
		if experienceState.Age == 0 {
			experienceState.Age = 1
		}
		// 读档时旧 AGE III 经验可能高于新上限：按派生上限夹紧一次
		if experienceState.Age >= 3 {
			cap := sim.ExperienceCapOf(experienceState.Age,
				sim.ExperienceUnlocksOf(experienceState.Age, restoredSites, restoredTech))
			experienceState = sim.ClampExperience(experienceState, cap)
		}
	}
	experience := &sim.ExperienceRuntime{State: experienceState, Notices: []sim.ExperienceNotice{}}
	snowState := sim.SnowCoverState{Level: 0, HourAt: lastMealAt}
	if saved != nil && saved.SnowCover != nil {
		snowState = *saved.SnowCover
	}

	runtime, err := ecs.NewRuntime(ecs.RuntimeOptions{
		Resources: []ecs.Entry{
			ecs.EntryOf(Grid, &grid),
			ecs.EntryOf(Tiles, tiles),
			ecs.EntryOf(Props, &props),
			ecs.EntryOf(Fish, fish),
			ecs.EntryOf(Expansion, &ExpansionState{Direction: direction, Parcels: parcels}),
			ecs.EntryOf(Time, &sim.WorldTime{Seconds: startSeconds, Speed: sim.DefaultSpeed, LastAt: startSeconds}),
			ecs.EntryOf(Sites, &restoredSites),
			ecs.EntryOf(CaravanPost, restoredPost),
			// 当次行程是后加的：旧档没带就让 Game/UpdateCaravan 按时刻重建。
			ecs.EntryOf(Caravan, caravanTripOf(saved)),
			ecs.EntryOf(Roads, &restoredRoads),
			ecs.EntryOf(Harvests, &harvests),
			ecs.EntryOf(Plantations, &restoredPlantations),
			ecs.EntryOf(Sawmills, &sawmills),
			ecs.EntryOf(Smokehouses, &smokehouses),
			ecs.EntryOf(BrickKilns, &brickKilns),
			ecs.EntryOf(Workshops, &workshops),
			ecs.EntryOf(Storage, store),
			ecs.EntryOf(Carts, &carts),
			ecs.EntryOf(Supplies, &suppliesState),
			ecs.EntryOf(MealPlan, mealPlan),
			ecs.EntryOf(Consumption, consumption),
			ecs.EntryOf(SnowCover, &snowState),
			ecs.EntryOf(Villagers, &villagers),
			ecs.EntryOf(Plantings, &plantings),
			// 科技是后加的：旧档没有它按什么都没买；0.2.10-2 的 tax 字段读成已买 Taxation。
			ecs.EntryOf(Tech, restoredTech),
			ecs.EntryOf(Experience, experience),
			// 心情节拍队列不入档：开局恒空，消费系统入队、SettleMood 结算完就清（v0.4.0）
			ecs.EntryOf(MoodQueue, &[]MoodBeat{}),
			// 镇志 / 节庆 / 请愿 / 订单 / 门外客人（v0.4.0）：旧档无键按缺省读
			ecs.EntryOf(Chronicle, chronicleOf(saved)),
			ecs.EntryOf(Arrivals, arrivalsOf(saved)),
			ecs.EntryOf(Festival, festivalOf(saved)),
			ecs.EntryOf(Petitions, petitionsOf(saved)),
			ecs.EntryOf(Orders, ordersOf(saved)),
		},
		Services: []ecs.Entry{
			ecs.EntryOf(HostInput, input),
		},
	})
	if err != nil {
		panic("[game] " + err.Error())
	}

	world := &GameWorld{
		Input:            input,
		terrainKey:       terrainKind,
		name:             name,
		baseTiles:        baseTiles,
		runtime:          runtime,
		cachedFields:     []sim.FarmFieldView{},
		cachedFieldSlots: []sim.TileCoord{},
		cachedSpots:      noSpots,
	}
	return world
}

// caravanTripOf 是当次行程的初始值：旧档没带是 nil（TS `saved?.caravanTrip ?? null`）。
func caravanTripOf(saved *sim.GameSave) *sim.CaravanTrip {
	if saved == nil {
		return nil
	}
	return saved.CaravanTrip
}

// Tick 跑一帧（TS tick()；TS Result 拆成 Go 双返回）。
func (w *GameWorld) Tick() (ecs.FrameSummary, *ecs.FrameError) {
	return w.runtime.Tick(GameSchedule)
}

// Save 是持久化快照：静态地形不进存档，照种子重建（TS save()）。
func (w *GameWorld) Save() sim.GameSave {
	time := resValue(w.runtime, Time)
	grid := resValue(w.runtime, Grid)
	props := resValue(w.runtime, Props)
	fish := resValue(w.runtime, Fish)
	sites := resValue(w.runtime, Sites)
	roads := resValue(w.runtime, Roads)
	harvests := resValue(w.runtime, Harvests)
	plantations := resValue(w.runtime, Plantations)
	sawmills := resValue(w.runtime, Sawmills)
	smokehouses := resValue(w.runtime, Smokehouses)
	brickKilns := resValue(w.runtime, BrickKilns)
	workshops := resValue(w.runtime, Workshops)
	store := resValue(w.runtime, Storage)
	carts := resValue(w.runtime, Carts)
	supplies := resValue(w.runtime, Supplies)
	consumption := resValue(w.runtime, Consumption)
	snowState := resValue(w.runtime, SnowCover)
	mealPlan := resValue(w.runtime, MealPlan)
	experience := resValue(w.runtime, Experience)
	tech := resValue(w.runtime, Tech)
	plantings := resValue(w.runtime, Plantings)
	post := resValue(w.runtime, CaravanPost)
	caravan := resValue(w.runtime, Caravan)
	villagers := resValue(w.runtime, Villagers)

	experienceSaved := experience.State
	choices := mealPlan.Choices
	chronicle := resValue(w.runtime, Chronicle)
	festival := resValue(w.runtime, Festival)
	petitions := resValue(w.runtime, Petitions)
	orders := resValue(w.runtime, Orders)
	arrivals := resValue(w.runtime, Arrivals)
	terrainSaved := w.terrainKey
	expansionState := resValue(w.runtime, Expansion)
	frame := grid.Frame
	direction := expansionState.Direction
	parcels := append([]int(nil), expansionState.Parcels...)
	scope := scopeOf(grid)
	savedProps := sim.MapProps{
		Trees:    []sim.TreePlacement{},
		Rocks:    []sim.RockPlacement{},
		Deposits: []sim.DepositPlacement{},
	}
	for _, tree := range props.Trees {
		if scope[sim.TileKey(tree.TileCoord)] {
			savedProps.Trees = append(savedProps.Trees, tree)
		}
	}
	for _, rock := range props.Rocks {
		if scope[sim.TileKey(rock.TileCoord)] {
			savedProps.Rocks = append(savedProps.Rocks, rock)
		}
	}
	for _, deposit := range props.Deposits {
		if scope[sim.TileKey(deposit.TileCoord)] {
			savedProps.Deposits = append(savedProps.Deposits, deposit)
		}
	}
	return sim.GameSave{
		Version:     sim.SaveVersion,
		Seed:        grid.Seed,
		Name:        w.name,
		Terrain:     &terrainSaved,
		Frame:       &frame,
		Expansion:   &direction,
		Parcels:     &parcels,
		Seconds:     time.Seconds,
		Props:       savedProps,
		Cleared:     w.clearedKeys(),
		Fish:        sim.FishSaveEntriesOf(grid.Frame, fish),
		Sites:       *sites,
		CaravanPost: caravanPostValueOf(post),
		CaravanTrip: caravan,
		Roads:       *roads,
		Harvests:    *harvests,
		Plantations: *plantations,
		Sawmills:    sawmills,
		Smokehouses: smokehouses,
		BrickKilns:  brickKilns,
		Workshops:   workshops,
		Storage:     *store,
		Carts:       *carts,
		Supplies:    supplies,
		Consumption: *consumption,
		SnowCover:   &sim.SnowCoverState{Level: snowState.Level, HourAt: snowState.HourAt},
		MealChoices: &choices,
		Experience:  &experienceSaved,
		Chronicle:   chronicle,
		Tech:        tech,
		Plantings:   plantings,
		Villagers:   *villagers,
		Festival:    festival,
		Petition:    petitions,
		Orders:      orders,
		Arrivals:    arrivals,
	}
}

// chronicleOf / arrivalsOf / festivalOf / petitionsOf / ordersOf 是五态的读档缺省
// （TS `saved?.x ?? 缺省`）：旧档没有这一键按空镇志 / 没人 / 缺省读。
func chronicleOf(saved *sim.GameSave) *ChronicleState {
	if saved != nil && saved.Chronicle != nil {
		return saved.Chronicle
	}
	return &ChronicleState{Milestones: []MilestoneEntry{}, Events: []ChronicleEvent{}}
}

func arrivalsOf(saved *sim.GameSave) *ArrivalsState {
	if saved == nil {
		return nil
	}
	return saved.Arrivals
}

func festivalOf(saved *sim.GameSave) *FestivalState {
	if saved != nil && saved.Festival != nil {
		return saved.Festival
	}
	return &FestivalState{}
}

func petitionsOf(saved *sim.GameSave) *PetitionState {
	if saved != nil && saved.Petition != nil {
		return saved.Petition
	}
	return &PetitionState{}
}

func ordersOf(saved *sim.GameSave) *OrdersState {
	if saved != nil && saved.Orders != nil {
		return saved.Orders
	}
	return &OrdersState{}
}

// sameInputs 是 view 缓存判「世界动没动」：逐项 == 比较（资源是指针、秒数是 float64，
// 都可比较；合同 §2 的指针约定靠它成立）。
