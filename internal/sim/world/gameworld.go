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
// 旧档趋势快照只有老四项，JSON 缺键解出的零值 TrendState 当缺省补平
// （Go 无法区分「JSON 缺键」与「显式零值」，按缺省处理，见交付报告）。
func flatIfMissing(trends sim.TrendStates) sim.TrendStates {
	out := sim.FlatTrends
	for _, kind := range sim.ResourceKinds {
		value := trends.At(kind)
		if value != (sim.TrendState{}) {
			out = out.With(kind, value)
		}
	}
	return out
}

// harvestViewOf 是采集状态 → 读模型：剩多少、满没满、这一带有没采空。
func (w *GameWorld) clearedKeys() []int32 {
	current := resValue(w.runtime, Tiles)
	cleared := make([]int32, 0, len(w.grid.Cells))
	for _, cell := range w.grid.Cells {
		base, baseOK := w.baseTiles.Get(cell)
		now, nowOK := current.Get(cell)
		if baseOK && base.Element != "" && (!nowOK || now.Element == "") {
			cleared = append(cleared, sim.LocalKey(w.grid.Frame, cell.Col, cell.Row))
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
	grid := sim.ShapeMap(options.Frame, seed)
	// 地形档：存档优先（认不出回标准），新局看 options.Terrain（TS terrainKindOf 归一）。
	terrainKind := options.Terrain
	if saved != nil && saved.Terrain != nil {
		terrainKind = *saved.Terrain
	}
	if !sim.IsTerrainKind(terrainKind) {
		terrainKind = sim.DefaultTerrain
	}
	terrain := sim.BuildTerrain(grid.Frame, grid.Inside, grid.Seed, sim.TerrainProfiles[terrainKind])
	covers := sim.BuildCovers(terrain, grid.Seed)
	// 种子生成的格子底表：存档的 cleared 与它对差。
	baseTiles := sim.BuildTileMap(grid.Frame, terrain, covers)
	tiles := baseTiles
	if saved != nil {
		for _, key := range saved.Cleared {
			tiles = tiles.WithoutElement(sim.DecodeLocalKey(grid.Frame, key))
		}
	}

	var props sim.MapProps
	if saved != nil {
		props = saved.Props
	} else {
		props = sim.BuildMapProps(terrain, grid.Seed, covers)
	}

	var fish *sim.FishMap
	if saved == nil {
		fish = sim.BuildFish(terrain, grid.Seed)
	} else {
		fish = sim.FishMapOf(grid.Frame, saved.Fish)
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
			Past:       base,
			SampledAt:  startSeconds,
			Trends:     sim.FlatTrends,
		}
	} else {
		warehouses := make([]sim.WarehouseStore, len(saved.Storage.Warehouses))
		copy(warehouses, saved.Storage.Warehouses)
		store = &sim.StoreState{
			Camp:       saved.Storage.Camp,
			Warehouses: warehouses,
			Past:       saved.Storage.Past,
			SampledAt:  saved.Storage.SampledAt,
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
	}
	experience := &sim.ExperienceRuntime{State: experienceState, Notices: []sim.ExperienceNotice{}}

	runtime, err := ecs.NewRuntime(ecs.RuntimeOptions{
		Resources: []ecs.Entry{
			ecs.EntryOf(Grid, &grid),
			ecs.EntryOf(Tiles, tiles),
			ecs.EntryOf(Props, &props),
			ecs.EntryOf(Fish, fish),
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
			ecs.EntryOf(Storage, store),
			ecs.EntryOf(Carts, &carts),
			ecs.EntryOf(MealPlan, mealPlan),
			ecs.EntryOf(Consumption, consumption),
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
		grid:             grid,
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
	props := resValue(w.runtime, Props)
	fish := resValue(w.runtime, Fish)
	sites := resValue(w.runtime, Sites)
	roads := resValue(w.runtime, Roads)
	harvests := resValue(w.runtime, Harvests)
	plantations := resValue(w.runtime, Plantations)
	sawmills := resValue(w.runtime, Sawmills)
	smokehouses := resValue(w.runtime, Smokehouses)
	store := resValue(w.runtime, Storage)
	carts := resValue(w.runtime, Carts)
	consumption := resValue(w.runtime, Consumption)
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
	return sim.GameSave{
		Version:     sim.SaveVersion,
		Seed:        w.grid.Seed,
		Name:        w.name,
		Terrain:     &terrainSaved,
		Seconds:     time.Seconds,
		Props:       *props,
		Cleared:     w.clearedKeys(),
		Fish:        sim.FishSaveEntriesOf(w.grid.Frame, fish),
		Sites:       *sites,
		CaravanPost: caravanPostValueOf(post),
		CaravanTrip: caravan,
		Roads:       *roads,
		Harvests:    *harvests,
		Plantations: *plantations,
		Sawmills:    sawmills,
		Smokehouses: smokehouses,
		Storage:     *store,
		Carts:       *carts,
		Consumption: *consumption,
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
