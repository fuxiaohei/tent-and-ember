package world

// readmodel.go（TS game/world/readModel 1:1 的 Go 侧）：只读快照的派生与组装——
// WorldView 的类型、仓储/采集视图构建与 View() 全量。P2-1 拆分自 gameworld.go
// （构造/存取留在彼处，本文件只做「世界状态 → 读数」）。

import (
	"math"
	"slices"

	sim "tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/ecs"
)

// StoreView 是一座能收货的仓储：营地或仓库。
type StoreView struct {
	Coord    sim.TileCoord
	Building string
	Stock    sim.ResourceStock
	Capacity float64
	Total    float64
}

// FarmView 是种植园的田里在采哪一块、场里存了多少食物。
type FarmView struct {
	// Crop 是这一片现在种的是什么作物。
	Crop string
	// CropChoices 是这座园现在能选的作物：买下 Corn 科技后才有玉米（视图，无 json）。
	CropChoices []string
	// Target 是正在采的田；nil = 没在采。
	Target     *sim.TileCoord
	Harvesting bool
	Stored     float64
	Capacity   float64
	Full       bool
}

// RawSlotView 是加工建筑的一条原料仓读值。
type RawSlotView struct {
	Kind     string
	Stored   float64
	Capacity float64
}

// ProcessView 是加工建筑（锯木厂 / 熏鱼坊）的原料仓与产品仓读值。
type ProcessView struct {
	// Product 是哪种资源：锯木厂木板、熏鱼坊熏鱼。
	Product string
	// Raws 是原料仓各条：锯木厂一条木头，熏鱼坊木头 + 鱼。
	Raws     []RawSlotView
	Stored   float64
	Capacity float64
	Full     bool
}

// CartView 是推车走到哪儿：世界算好进度，场景只管按它插值。
type CartView struct {
	Load float64
	// Dest 是这一趟送到哪一格。
	Dest sim.TileCoord
	// Phase 是当前这一段走了多少，0~1。
	Phase float64
	// Returning 是 true = 卸完货往回走。
	Returning bool
}

// CaravanView 是商队行程的读数：场景按 Stage + Progress 摆队形，UI 按 Stage 判气泡。
type CaravanView struct {
	Stage sim.CaravanStage
	// Target 是落脚格。
	Target sim.TileCoord
	// Route 是路线：出现点 → 落脚格（含两端）。
	Route []sim.TileCoord
	// Progress 是沿路线的行程进度 0~1：去程涨、回程落。
	Progress float64
}

// PlantingView 是一格正在长的幼林：在哪个格子、长到几成。
type PlantingView struct {
	Coord sim.TileCoord
	// Progress 是 0~1：已经长的生长期秒 / 这一格成熟要的秒数。
	Progress float64
}

// TradeOfferView 是一行卖单的读值：步长、当次价与当前库存能卖几个整步。
// TradeOrderView 是一张订单的读数：清单 + 酬金 + 交没交（v0.4.0）。
type TradeOrderView struct {
	Items []sim.OrderItem `json:"items"`
	Coins float64         `json:"coins"`
	Done  bool            `json:"done"`
}

type TradeOfferView struct {
	Kind string
	Lot  float64
	// Price 是一步换多少金币。
	Price float64
	// Max 是库存能凑出几个整步（余数不算）。
	Max float64
}

// TechOfferView 是科技区一张卡（TS TechCard：id + 费用）。
type TechOfferView struct {
	ID   string             `json:"id"`
	Cost []sim.ResourceCost `json:"cost"`
}

// TechView 是科技：已买下的 id 按买下顺序；科技区显示本期商队摆出来还没买的卡。
type TechView struct {
	Owned  []string
	Offers []TechOfferView
}

// TradeView 是交易的读值：能不能卖 + 本次来访的可卖清单。
type TradeView struct {
	// Reason 是锁因："" ⇔ TS null = 可成交（商队歇脚 ~ 起身离开，与金币 bubble 同一段）。
	Reason string
	// Offer 是本次来访的清单：dock 打开就有几行。
	Offer []TradeOfferView
	// Orders 是本次来访的组合订单（v0.4.0）。
	Orders []TradeOrderView
	// Buy 是金币买货清单（v0.4.0）。
	Buy []sim.BuyOffer
	// FreeSpace 是各仓剩余容量合计（v0.4.0）。
	FreeSpace float64
	// Tech 是 Trade Dock 下方的科技。
	Tech TechView
}

// SiteView 是场景要画的一座建筑：在哪一格、画到哪一步（TS interface SiteView extends BuildSite）。
type SiteView struct {
	sim.BuildSite
	Stage sim.SiteStage
	// Progress 是建造进度 0~1（两段合起来算）。
	Progress float64
	// Working 是已经在动工：岗位满员且到岗时刻已到。场景据此让人出来干活。
	Working bool
	// WorkNow 是现在在不在这一座的工作时段里：工人出没 / 采集动作按它，不跟全村作息。
	WorkNow bool
	// LumberUpgrade 是伐木场升级成 timber camp 卡在哪一项：nil = 不带这一项（没解锁科技），
	// 指向 "" ⇔ TS null = 可以升级。
	LumberUpgrade *string
	// QuarryUpgrade 是采石场升级石料场卡在哪一项（v0.4.8）。
	QuarryUpgrade *string
	// ResidenceUpgrade 是住宅升级石造住宅卡在哪一项（v0.4.8）。
	ResidenceUpgrade *string
	// Harvest 是建成的伐木场带采集读值；别的建筑没有。
	Harvest *HarvestView
	// Farm 是建成的种植园带田与库存读值。
	Farm *FarmView
	// Process 是建成的锯木厂 / 熏鱼坊带加工读值。
	Process *ProcessView
	// Cart 是有车在路上的伐木场带这一项；场景按它摆推车的人。
	Cart *CartView
	// SupplyCart 是仓库送货车的小车位置段（v0.4.8）。
	SupplyCart *sim.HomeCartProgress
}

// MealView 是人口消耗读值：最近一餐的时点与结果（TS interface MealView extends MealTally）。
type MealView struct {
	sim.MealTally
	At float64
}

// TownView 是小镇消耗预估：每天多少、过冬还要多少。
type TownView struct {
	// Daily 是当前季节一整天的消耗：口粮按份、木含维护与冬季柴火、石是维护。
	Daily sim.DailyConsumption
	// WinterDays 是从今天算起冬天还剩几天（不在冬天按整冬 5 天）。
	WinterDays int
	// Winter 是这些天按冬季速率算的过冬总量。
	Winter sim.DailyConsumption
}

// WorldView 是世界快照：HUD / 场景只读这一份。
// Grid/Tiles/Props/Fish 直接交回资源对象指针（TS 对象引用恒等语义，合同 §1 指针恒等）。
type WorldView struct {
	// Seconds 是游戏总秒数。
	Seconds float64
	// Speed 是当前倍率。
	Speed sim.GameSpeed
	// Clock 是当天的时钟读数。
	Clock sim.GameClock
	// Grid 是地图形状。
	Grid *sim.MapShape
	// Expansion 是第二块地的方向（v0.4.8）。
	Expansion sim.ExpansionDirection
	// Parcels 是已解锁块号（v0.4.8）。
	Parcels []int
	// Tiles 是坐标 → 格子信息。
	Tiles *sim.TileMap
	// Props 是树与石头的位置。
	Props *sim.MapProps
	// Fish 是每格鱼的储量：cap / current。
	Fish *sim.FishMap
	// Sites 是已经落下的建筑。
	Sites []SiteView
	// CaravanPost 是商队出现点那格旗标：市场落下时挑定，没市场是 nil。
	CaravanPost *sim.TileCoord
	// Caravan 是当次来访：不在场是 nil（空窗 / 没市场）。
	Caravan *CaravanView
	// Trade 是交易：锁因与本次来访的可卖清单。
	Trade TradeView
	// Plantings 是正在长的幼林：场景用不到（树已经摆进 props），地块卡读进度。
	Plantings []PlantingView
	// Fields 是已经种下的莓果田：场景画田、地块卡读茬口。
	Fields []sim.FarmFieldView
	// FieldSlots 是种植园预留的六格（含还没种的）：建筑不能再落上去。
	FieldSlots []sim.TileCoord
	// Roads 是已经铺出来的土路。
	Roads []sim.RoadLink
	// StoneRoads 是已买下石板路科技（路面边提速，v0.4.8）。
	StoneRoads bool
	// Villagers 是居民：营地建成后一次长齐，工作地以后由岗位系统改。
	Villagers []sim.Villager
	// VillageSpots 是每座住址周围能站的空位；没人时为空。
	VillageSpots []sim.HomeSpotRing
	// Population 是人口栏读的三个数。
	Population sim.PopulationCount
	// VillagersOut 是这会儿人该不该在外面：08:00~18:00；夜里人在屋里，人口照算。
	VillagersOut bool
	// Meal 是最近一餐吃了多少、缺多少；界面按它提示。
	Meal MealView
	// MealChoices 是小镇只吃哪几种口粮：Town 面板按它勾选。
	MealChoices []string
	// Town 是小镇消耗预估：Town 面板的 Consumption 块。
	Town TownView
	// Experience 是经验条读数：当前值 / 当前上限 / 总最大值 / 当前纪元。
	Experience sim.ExperienceView
	// CampUpgrade 是营地升级成 grand camp 卡在哪一项："" ⇔ TS null = 条件齐了
	// （经验到顶 + 付得起 + 有附属格空位）。
	CampUpgrade sim.UpgradeBlock
	// Storage 是所有仓储的合计：资源栏数字用。
	Storage sim.ResourceStock
	// ResourceTrends 是每种资源的趋势方向：整点采样结算，资源栏符号用。
	ResourceTrends sim.TrendStates
	// Stores 是营地带工地就有一条，仓库落下就有一条。
	Stores []StoreView
	// Supplies 是各住址的工具架（v0.4.8）。
	Supplies []sim.HomeSupply
	// Snow 是积雪上下文：渲染按它逐件挑盖雪的件（v0.4.8）。
	Snow sim.SnowCoverStamp
	// CityGoal 是建城收尾读数（v0.4.8）。
	CityGoal CityGoalView
	// Goal 是目标条：camp / age / milestone / founded 四态（v0.4.0）。
	Goal GoalView
	// Chronicle 是镇志面板：全部里程碑 + 大事记（v0.4.0）。
	Chronicle ChronicleView
	// Founded 是建镇总结：没建镇是 nil（v0.4.0）。
	Founded *FoundedView
	// Festival 是节庆读数（v0.4.0）。
	Festival FestivalView
	// Omen 是年景读数（v0.4.0）。
	Omen OmenView
	// Petition 是请愿读数：没愿望是 nil（v0.4.0）。
	Petition *PetitionView
	// Homes 是住户占位（v0.4.0 census）。
	Homes []HomeOccupancy
	// Guests 是门外客人读数：门口没人是 nil（v0.4.0）。
	Guests *GuestView
	// SelectedVillager 是选中那个人的名片：没选中是 nil（v0.4.0）。
	SelectedVillager *SelectedVillagerView
	// GreatCampUpgrade 是建镇卡在哪一项："" ⇔ TS null（v0.4.0）。
	GreatCampUpgrade sim.UpgradeBlock
}

// GameWorldOptions 是开局配置（TS GameWorldOptions）。
type GameWorldOptions struct {
	// Frame 是地图帧：形状在这个尺寸里生成。
	Frame sim.TileFrame
	// Seed 是地图种子，nil = 缺省种子（TS seed?: number → shapeMap 的默认值）。
	Seed *uint32
	// StartSeconds 是开局游戏秒数，缺省 0。
	StartSeconds float64
	// Resources 是开局仓储，nil = DEFAULT_RESOURCES（?resource= 从这里进来）。
	Resources *sim.ResourceStock
	// Name 是地图名字，进存档用。
	Name string
	// Terrain 是地形四档（v0.4.0）：空 = 标准档；存档开局以存档为准（⑩ 进档）。
	Terrain sim.TerrainKind
	// Save 是存档开局：给了就按它恢复，种子 / 时间 / 状态都以存档为准。
	Save *sim.GameSave
}

// GameWorld 是游戏世界（TS GameWorld）：宿主输入 + 一帧 + 只读快照 + 存档。
type GameWorld struct {
	// Input 是宿主输入：页面只往字段里填，不直接写世界。
	Input *HostInputState

	name       string
	baseTiles  *sim.TileMap
	terrainKey sim.TerrainKind // 地形档（v0.4.0）：存档优先，认不出按标准
	runtime    *ecs.Runtime

	// view 缓存（TS createGameWorld 的 cached* 一组）。
	cached            *WorldView
	cachedInputs      []any
	cachedSites       *[]sim.BuildSite
	cachedVillagers   *[]sim.Villager
	cachedPlantations *[]sim.PlantationFarm
	cachedFields      []sim.FarmFieldView
	cachedFieldSlots  []sim.TileCoord
	cachedSpotTiles   *sim.TileMap
	cachedSpots       []sim.HomeSpotRing
	cachedStoreView   *storeViewCache
	// 场景用的树石快照：按解锁格滤一层；props / 形状不变就交回同一份。
	cachedPropsSource *sim.MapProps
	cachedScopedGrid  *sim.MapShape
	cachedScopedProps *sim.MapProps
}

// storeViewCache 是 storeViewOf 的失效缓存（TS cachedStoreView）。
type storeViewCache struct {
	state   *sim.StoreState
	camp    *sim.TileCoord
	storage sim.ResourceStock
	stores  []StoreView
}

// resValue 是 TS createGameWorld 里的 required：资源在 NewRuntime 里都注册过，缺了就是接线错了。
func harvestViewOf(harvest *sim.SiteHarvest, building string) HarvestView {
	spec, ok := sim.GatherSpecs[building]
	resource := "wood"
	exhausted := false
	if ok {
		resource = spec.Resource
		exhausted = sim.IsHarvestExhausted(spec, *harvest)
	}
	remaining := 0.0
	if harvest.Target != nil {
		remaining = math.Max(0, math.Floor(harvest.TargetAmount-harvest.Taken))
	}
	return HarvestView{
		Camp:      harvest.Camp,
		Resource:  resource,
		Target:    harvest.Target,
		Remaining: remaining,
		Stored:    harvest.Stored,
		Capacity:  float64(sim.GatherCapacity),
		Full:      sim.IsHarvestFull(*harvest),
		Exhausted: exhausted,
	}
}

// storeViewOf 是合计与每座仓储：仓储资源没变就交回同一份，资源栏不会每帧重绘。
func (w *GameWorld) storeViewOf(state *sim.StoreState, camp *sim.TileCoord, campBuilding string) (sim.ResourceStock, []StoreView) {
	sameCamp := false
	if w.cachedStoreView != nil {
		cached := w.cachedStoreView.camp
		if cached == nil || camp == nil {
			sameCamp = cached == nil && camp == nil
		} else {
			sameCamp = sim.SameCoord(cached, camp)
		}
	}
	if w.cachedStoreView != nil && w.cachedStoreView.state == state && sameCamp {
		return w.cachedStoreView.storage, w.cachedStoreView.stores
	}
	storage := state.Camp
	for _, warehouse := range state.Warehouses {
		storage = sim.AddStock(storage, warehouse.Stock)
	}
	stores := []StoreView{}
	if camp != nil {
		capacity, ok := sim.StorageCapacityOf(campBuilding)
		if !ok {
			capacity = 0
		}
		stores = append(stores, StoreView{
			Coord:    *camp,
			Building: campBuilding,
			Stock:    state.Camp,
			Capacity: capacity,
			Total:    sim.StorageTotal(state.Camp),
		})
	}
	for _, warehouse := range state.Warehouses {
		building := warehouse.Building
		if building == "" {
			building = "warehouse"
		}
		capacity, ok := sim.StorageCapacityOf(building)
		if !ok {
			capacity = 0
		}
		stores = append(stores, StoreView{
			Coord:    warehouse.Coord,
			Building: building,
			Stock:    warehouse.Stock,
			Capacity: capacity,
			Total:    sim.StorageTotal(warehouse.Stock),
		})
	}
	w.cachedStoreView = &storeViewCache{state: state, camp: camp, storage: storage, stores: stores}
	return storage, stores
}

// clearedKeys 是采掉元素的格：和种子底表对差，帧内局部键（TS clearedKeys）。
func sameInputs(inputs, cached []any) bool {
	if len(inputs) != len(cached) {
		return false
	}
	for i := range inputs {
		if inputs[i] != cached[i] {
			return false
		}
	}
	return true
}

// View 是只读快照：世界没动时交回同一个指针（TS view()）。
func (w *GameWorld) View() *WorldView {
	time := resValue(w.runtime, Time)
	grid := resValue(w.runtime, Grid)
	expansionState := resValue(w.runtime, Expansion)
	tiles := resValue(w.runtime, Tiles)
	props := resValue(w.runtime, Props)
	fish := resValue(w.runtime, Fish)
	sites := resValue(w.runtime, Sites)
	roads := resValue(w.runtime, Roads)
	villagers := resValue(w.runtime, Villagers)
	harvests := resValue(w.runtime, Harvests)
	plantations := resValue(w.runtime, Plantations)
	sawmills := resValue(w.runtime, Sawmills)
	smokehouses := resValue(w.runtime, Smokehouses)
	brickKilns := resValue(w.runtime, BrickKilns)
	workshops := resValue(w.runtime, Workshops)
	store := resValue(w.runtime, Storage)
	suppliesState := resValue(w.runtime, Supplies)
	consumption := resValue(w.runtime, Consumption)
	snowCoverState := resValue(w.runtime, SnowCover)
	mealPlan := resValue(w.runtime, MealPlan)
	experience := resValue(w.runtime, Experience)
	tech := resValue(w.runtime, Tech)
	techOwned := []string{}
	if tech != nil {
		techOwned = tech.Owned
	}
	treeOwned := tech != nil && slices.Contains(tech.Owned, "tree-planting")
	plantingState := resValue(w.runtime, Plantings)
	carts := resValue(w.runtime, Carts)
	post := resValue(w.runtime, CaravanPost)
	caravanState := resValue(w.runtime, Caravan)
	chronicleState := resValue(w.runtime, Chronicle)
	festivalState := resValue(w.runtime, Festival)
	petitionState := resValue(w.runtime, Petitions)
	ordersState := resValue(w.runtime, Orders)
	arrivalsState := resValue(w.runtime, Arrivals)
	inputState := w.Input

	// 上一帧的视图输入（顺序固定）：新增世界资源只在这里加一项。
	inputs := []any{
		time.Seconds,
		time.Speed,
		grid,
		expansionState,
		tiles,
		props,
		fish,
		sites,
		roads,
		villagers,
		harvests,
		plantations,
		sawmills,
		smokehouses,
		brickKilns,
		workshops,
		store,
		suppliesState,
		consumption,
		snowCoverState,
		mealPlan,
		experience,
		tech,
		plantingState,
		carts,
		post,
		caravanState,
		chronicleState,
		festivalState,
		petitionState,
		ordersState,
		arrivalsState,
		inputState.SelectVillager,
	}
	if w.cached != nil && w.cachedInputs != nil && sameInputs(inputs, w.cachedInputs) {
		return w.cached
	}

	if plantations != w.cachedPlantations {
		w.cachedPlantations = plantations
		w.cachedFields = sim.FarmFieldViews(*plantations)
		slots := []sim.TileCoord{}
		for _, farm := range *plantations {
			slots = append(slots, farm.Order...)
		}
		w.cachedFieldSlots = slots
	}

	// 空位按「人名单 + 建筑 + 格子表」算一次：三者不变就是同一份数组，
	// 场景层按引用判断要不要重新挑站。
	spotsStale := villagers != w.cachedVillagers || sites != w.cachedSites || tiles != w.cachedSpotTiles
	w.cachedSites = sites
	w.cachedVillagers = villagers
	w.cachedSpotTiles = tiles
	if spotsStale {
		groups := []sim.HomeSpotRing{}
		seen := map[string]bool{}
		for _, villager := range *villagers {
			key := sim.TileKey(villager.Home)
			if seen[key] {
				continue
			}
			seen[key] = true
			groups = append(groups, sim.HomeSpotRing{
				Home:  villager.Home,
				Spots: sim.HomeSpots(villager.Home, tiles, *sites),
			})
		}
		w.cachedSpots = groups
	}

	clock := sim.ClockAt(time.Seconds)
	var campSite *sim.BuildSite
	for i := range *sites {
		if sim.IsCampBuilding((*sites)[i].Building) {
			campSite = &(*sites)[i]
			break
		}
	}
	var campCoord *sim.TileCoord
	campBuilding := "base-camp"
	if campSite != nil {
		coord := campSite.Coord
		campCoord = &coord
		campBuilding = campSite.Building
	}
	finishedBuildings := 0
	for i := range *sites {
		if sim.StageAt((*sites)[i], time.Seconds) == "finished" {
			finishedBuildings++
		}
	}
	winterDays := sim.WinterDaysLeftAt(time.Seconds)
	winterNow := sim.IsFrozenSeason(sim.CalendarAt(time.Seconds).Season)
	derivedStorage, derivedStores := w.storeViewOf(store, campCoord, campBuilding)

	var postCoord *sim.TileCoord
	if post != nil {
		coord := post.Coord
		postCoord = &coord
	}

	var visitStage sim.CaravanStage
	var visitProgress float64
	visitOK := false
	if caravanState != nil {
		visitStage, visitProgress, visitOK = sim.CaravanVisitAt(time.Seconds, *caravanState)
	}

	var marketSite *sim.BuildSite
	for i := range *sites {
		if (*sites)[i].Building == "market" {
			marketSite = &(*sites)[i]
			break
		}
	}

	tradeYear := sim.CalendarAt(time.Seconds).Year
	if caravanState != nil {
		tradeYear = caravanState.Year
	}
	tradeOffer := sim.TradeOfferOf(sim.TradePoolOf(experience.State.Age), grid.Seed, tradeYear, sim.MarketRateAt(time.Seconds, grid.Seed))
	tradeLots := sim.TradableLotsOf(tradeOffer, derivedStorage)

	// TradeView.reason："" ⇔ TS null = 可成交。
	reason := ""
	switch {
	case marketSite == nil:
		reason = "no-market"
	case !visitOK || (visitStage != "resting" && visitStage != "camped"):
		reason = "no-caravan"
	}
	offer := make([]TradeOfferView, len(tradeOffer))
	for i, item := range tradeOffer {
		offer[i] = TradeOfferView{Kind: item.Kind, Lot: item.Lot, Price: item.Price, Max: float64(tradeLots[i])}
	}

	// —— v0.4.0 读数派生（TS readModel 新段，⑩ 换代接上）——
	viewCal := sim.CalendarAt(time.Seconds)
	omenID := sim.OmenOf(grid.Seed, viewCal.Year)
	omenSeason := sim.OmenSeasonOf(omenID)
	// 预估的柴火倍率：无条件取年景的 fuelRate（只有暖冬 / 严冬 ≠ 1，TS 同款）
	omenFuelRate := sim.FuelRateOf(omenID)
	// trade.buy / freeSpace / orders
	buyOffer := sim.BuyOfferOf(sim.TradeSpecs)
	freeSpace := 0.0
	for _, s := range derivedStores {
		freeSpace += math.Max(0, s.Capacity-s.Total)
	}
	orderViews := make([]TradeOrderView, 0, len(ordersState.Orders))
	for i, order := range ordersState.Orders {
		done := false
		for _, d := range ordersState.Done {
			if d == i {
				done = true
				break
			}
		}
		orderViews = append(orderViews, TradeOrderView{Items: order.Items, Coins: order.Coins, Done: done})
	}
	// 目标条 / 镇志 / 建镇总结 / 建城收尾
	milestoneFacts := sim.MilestoneFactsOf(sim.MilestoneFactsInput{
		Seconds:     time.Seconds,
		Sites:       *sites,
		Storage:     derivedStorage,
		People:      len(*villagers),
		MealChoices: mealKindsOf(mealPlan.Choices),
		Deliveries:  chronicleState.Deliveries,
		Trades:      chronicleState.Trades,
		Festivals:   chronicleState.Festivals,
		IncidentAt:  chronicleState.IncidentAt,
		Age:         experience.State.Age,
		TechOwned:   techOwned,
		Parcels:     expansionState.Parcels,
	})
	doneMilestones := map[sim.MilestoneID]bool{}
	for _, entry := range chronicleState.Milestones {
		doneMilestones[entry.ID] = true
	}
	experienceUnlocks := sim.ExperienceUnlocksOf(experience.State.Age, *sites, tech)
	experienceCap := sim.ExperienceCapOf(experience.State.Age, experienceUnlocks)
	stoneResidences := 0
	for i := range *sites {
		if (*sites)[i].Building == "stone-residence" && sim.StageAt((*sites)[i], time.Seconds) == "finished" {
			stoneResidences++
		}
	}
	cityGoal := CityGoalView{
		CompletedAt: chronicleState.CityCompletedAt,
		Met: chronicleState.FoundedAt != nil && sim.CityGoalMet(sim.CityGoalFacts{
			Value:           experience.State.Value,
			Cap:             experienceCap,
			People:          len(*villagers),
			TechOwned:       techOwned,
			Parcels:         expansionState.Parcels,
			StoneResidences: stoneResidences,
		}),
	}
	nextMilestone, hasMilestone := sim.NextMilestoneOf(doneMilestones, experience.State.Age)
	var goalView GoalView
	switch {
	case campSite == nil:
		goalView = GoalView{Kind: "camp"}
	case cityGoal.CompletedAt != nil:
		goalView = GoalView{Kind: "founded"}
	case !hasMilestone:
		goalView = GoalView{Kind: "age", Age: &GoalAgeProgress{
			Current: math.Min(experience.State.Value, experienceCap),
			Target:  experienceCap,
		}}
	default:
		var progress *sim.MilestoneProgress
		if value, ok := sim.MilestoneProgressOf(nextMilestone, milestoneFacts); ok {
			progress = &value
		}
		goalView = GoalView{Kind: "milestone", ID: string(nextMilestone.ID), XP: float64(nextMilestone.XP), Progress: progress}
	}
	chronicleView := ChronicleView{Entries: []ChronicleEntryView{}, Events: chronicleState.Events}
	for _, spec := range sim.MilestoneSpecs {
		entry := ChronicleEntryView{ID: string(spec.ID), Age: spec.Age, XP: float64(spec.XP)}
		for _, done := range chronicleState.Milestones {
			if done.ID == spec.ID {
				at := done.At
				entry.At = &at
				break
			}
		}
		chronicleView.Entries = append(chronicleView.Entries, entry)
	}
	var foundedView *FoundedView
	if chronicleState.FoundedAt != nil {
		foundedView = &FoundedView{
			At:         *chronicleState.FoundedAt,
			Days:       int(math.Floor(*chronicleState.FoundedAt/sim.DayGameSeconds)) + 1,
			Population: len(*villagers),
			Buildings:  sim.BuildingCountsOf(*sites),
			TradeValue: chronicleState.TradeValue,
			Festivals:  chronicleState.Festivals,
			Departures: chronicleState.Departures,
		}
	}
	// 节庆：今年这场的确认 / 开窗 / 结果 / 在席
	festivalAtNext := sim.NextFestivalAt(time.Seconds, grid.Seed)
	festivalConfirmed := festivalState.ConfirmedFor != nil && *festivalState.ConfirmedFor == festivalAtNext
	var festivalResult *string
	if festivalState.LastFestivalAt != nil && *festivalState.LastFestivalAt == festivalAtNext {
		festivalResult = festivalState.LastResult
	}
	festivalHolding := festivalConfirmed &&
		time.Seconds >= festivalAtNext &&
		time.Seconds < festivalAtNext+(sim.FestivalEndHour-sim.FestivalHour)*3600
	festivalView := FestivalView{
		ID:        sim.FestivalOf(sim.CalendarAt(festivalAtNext).Year, grid.Seed),
		At:        festivalAtNext,
		Cost:      sim.FestivalCostOf(len(*villagers), grid.Seed, sim.CalendarAt(festivalAtNext).Year),
		Confirmed: festivalConfirmed,
		Open: experience.State.Age >= 2 &&
			time.Seconds < sim.FestivalDeadlineAt(sim.CalendarAt(festivalAtNext).Year, grid.Seed),
		Result:  festivalResult,
		Holding: festivalHolding,
	}
	// 请愿：当前愿望或最近了结那条
	var petitionView *PetitionView
	wish := (*sim.Petition)(nil)
	if petitionState.Current != nil {
		wish = petitionState.Current
	} else if petitionState.Last != nil {
		wish = &petitionState.Last.Petition
	}
	if wish != nil {
		name := ""
		for _, v := range *villagers {
			if v.ID == wish.VillagerID {
				name = v.Name
				break
			}
		}
		var result *string
		if petitionState.Current == nil && petitionState.Last != nil {
			result = &petitionState.Last.Result
		}
		petitionView = petitionViewOf(wish, result, name, time.Seconds)
	}
	tradeOwned := techOwned
	tradeOffers := []TechOfferView{}
	if tech != nil {
		if tech.Offer != nil {
			for _, id := range tech.Offer.IDs {
				if slices.Contains(tradeOwned, id) {
					continue
				}
				if spec := sim.TechSpecOf(id); spec != nil {
					tradeOffers = append(tradeOffers, TechOfferView{ID: spec.ID, Cost: spec.Cost})
				}
			}
		}
	}

	plantingViews := []PlantingView{}
	for _, state := range *plantingState {
		for _, grove := range state.Groves {
			plantingViews = append(plantingViews, PlantingView{
				Coord:    grove.Coord,
				Progress: math.Min(grove.Grown/sim.PlantingMatureSeconds(grove.Cover), 1),
			})
		}
	}

	siteViews := make([]SiteView, 0, len(*sites))
	for i := range *sites {
		site := (*sites)[i]
		stage := sim.StageAt(site, time.Seconds)

		var harvestState *sim.SiteHarvest
		for j := range *harvests {
			if sim.SameCoord(&(*harvests)[j].Camp, &site.Coord) {
				harvestState = &(*harvests)[j]
				break
			}
		}
		var farmState *sim.PlantationFarm
		for j := range *plantations {
			if sim.SameCoord(&(*plantations)[j].Coord, &site.Coord) {
				farmState = &(*plantations)[j]
				break
			}
		}
		var mill *sim.SawmillWork
		for j := range *sawmills {
			if sim.SameCoord(&(*sawmills)[j].Coord, &site.Coord) {
				mill = &(*sawmills)[j]
				break
			}
		}
		var shop *sim.SmokehouseWork
		for j := range *smokehouses {
			if sim.SameCoord(&(*smokehouses)[j].Coord, &site.Coord) {
				shop = &(*smokehouses)[j]
				break
			}
		}
		var kiln *sim.BrickKilnWork
		for j := range *brickKilns {
			if sim.SameCoord(&(*brickKilns)[j].Coord, &site.Coord) {
				kiln = &(*brickKilns)[j]
				break
			}
		}
		var forge *sim.WorkshopWork
		for j := range *workshops {
			if sim.SameCoord(&(*workshops)[j].Coord, &site.Coord) {
				forge = &(*workshops)[j]
				break
			}
		}
		var trip *sim.CartTrip
		for j := range *carts {
			if sim.SameCoord(&(*carts)[j].Camp, &site.Coord) {
				trip = &(*carts)[j]
				break
			}
		}
		var supplyTrip *sim.HomeCartTrip
		for j := range suppliesState.Carts {
			if sim.SameCoord(&suppliesState.Carts[j].Warehouse, &site.Coord) {
				supplyTrip = &suppliesState.Carts[j]
				break
			}
		}
		var supplyProgress *sim.HomeCartProgress
		if supplyTrip != nil {
			if progress, ok := sim.HomeCartProgressAt(*supplyTrip, time.Seconds); ok {
				supplyProgress = &progress
			}
		}
		var cartPhase float64
		var cartReturning bool
		cartOK := false
		if trip != nil {
			cartPhase, cartReturning, cartOK = sim.CartProgressAt(*trip, time.Seconds)
		}

		// farm.fields[farm.harvest.field] ?? null
		var field *sim.FarmField
		if farmState != nil && farmState.Harvest != nil {
			index := farmState.Harvest.Field
			if index >= 0 && index < len(farmState.Fields) {
				picked := farmState.Fields[index]
				field = &picked
			}
		}

		siteView := SiteView{
			BuildSite: site,
			Stage:     stage,
			Progress:  sim.ProgressAt(site, time.Seconds),
			Working:   site.StartedAt != nil && time.Seconds >= *site.StartedAt && stage != "finished",
			WorkNow:   sim.IsWorkHour(clock.Hours, sim.WorkHoursOf(site.Building)),
		}
		if harvestState != nil {
			harvest := harvestViewOf(harvestState, site.Building)
			siteView.Harvest = &harvest
		}
		if site.Building == "lumber-camp" && treeOwned {
			block := sim.LumberUpgradeBlock(site, tiles, *sites, w.cachedFieldSlots, postCoord, time.Seconds)
			siteView.LumberUpgrade = &block
		}
		if site.Building == "quarry" && tech != nil && slices.Contains(tech.Owned, "dig-stone") {
			block := sim.QuarryUpgradeBlock(site, tiles, *sites, w.cachedFieldSlots, postCoord, time.Seconds)
			siteView.QuarryUpgrade = &block
		}
		if site.Building == "residence" && tech != nil && slices.Contains(tech.Owned, "stone-residence") {
			block := sim.ResidenceUpgradeBlock(site, tiles, *sites, w.cachedFieldSlots, derivedStorage, postCoord, time.Seconds)
			siteView.ResidenceUpgrade = &block
		}
		if mill != nil {
			siteView.Process = &ProcessView{
				Product: "plank",
				Raws: []RawSlotView{
					{Kind: "wood", Stored: mill.Raw, Capacity: float64(sim.SawmillRawCapacity)},
				},
				Stored:   math.Floor(mill.Stored),
				Capacity: float64(sim.GatherCapacity),
				Full:     mill.Stored >= sim.GatherCapacity,
			}
		}
		if shop != nil {
			siteView.Process = &ProcessView{
				Product: "smoked-fish",
				Raws: []RawSlotView{
					{Kind: "wood", Stored: shop.RawWood, Capacity: float64(sim.SmokehouseRawCapacity)},
					{Kind: "fish", Stored: shop.RawFish, Capacity: float64(sim.SmokehouseRawCapacity)},
				},
				Stored:   math.Floor(shop.Stored),
				Capacity: float64(sim.GatherCapacity),
				Full:     shop.Stored >= sim.GatherCapacity,
			}
		}
		if kiln != nil {
			siteView.Process = &ProcessView{
				Product: "brick",
				Raws: []RawSlotView{
					{Kind: "wood", Stored: kiln.RawWood, Capacity: float64(sim.SmokehouseRawCapacity)},
					{Kind: "clay", Stored: kiln.RawClay, Capacity: float64(sim.SmokehouseRawCapacity)},
				},
				Stored:   math.Floor(kiln.Stored),
				Capacity: float64(sim.GatherCapacity),
				Full:     kiln.Stored >= sim.GatherCapacity,
			}
		}
		if forge != nil {
			siteView.Process = &ProcessView{
				Product: "tools",
				Raws: []RawSlotView{
					{Kind: "wood", Stored: forge.RawWood, Capacity: float64(sim.SmokehouseRawCapacity)},
					{Kind: "metal", Stored: forge.RawMetal, Capacity: float64(sim.SmokehouseRawCapacity)},
				},
				Stored:   math.Floor(forge.Stored),
				Capacity: float64(sim.GatherCapacity),
				Full:     forge.Stored >= sim.GatherCapacity,
			}
		}
		if farmState != nil {
			var farmTarget *sim.TileCoord
			if field != nil {
				coord := field.Coord
				farmTarget = &coord
			}
			siteView.Farm = &FarmView{
				Crop: farmState.Crop,
				// TS cropChoicesOf(tech?.owned ?? [])——tradeOwned 即那份清单
				CropChoices: sim.CropChoicesOf(tradeOwned),
				Target:      farmTarget,
				Harvesting:  farmState.Harvest != nil,
				Stored:      farmState.Stored,
				Capacity:    float64(sim.GatherCapacity),
				Full:        farmState.Stored >= sim.GatherCapacity,
			}
		}
		if trip != nil && cartOK {
			siteView.Cart = &CartView{
				Load:      trip.Load,
				Dest:      trip.Dest,
				Phase:     cartPhase,
				Returning: cartReturning,
			}
		}
		if site.Building == "warehouse" && supplyProgress != nil {
			siteView.SupplyCart = supplyProgress
		}
		siteViews = append(siteViews, siteView)
	}

	working := 0
	for _, villager := range *villagers {
		if villager.Workplace != nil {
			working++
		}
	}
	jobs := 0
	for i := range *sites {
		jobs += sim.JobSlotsOf((*sites)[i].Building)
	}

	var caravanView *CaravanView
	if visitOK && caravanState != nil {
		caravanView = &CaravanView{
			Stage:    visitStage,
			Target:   caravanState.Target,
			Route:    caravanState.Route,
			Progress: visitProgress,
		}
	}

	// 场景只画已解锁的地：锁着地块的树 / 石 / 矿不进快照（数据还在，翻开就露）
	if props != w.cachedPropsSource || grid != w.cachedScopedGrid {
		w.cachedPropsSource = props
		w.cachedScopedGrid = grid
		scope := scopeOf(grid)
		scoped := &sim.MapProps{
			Trees:    []sim.TreePlacement{},
			Rocks:    []sim.RockPlacement{},
			Deposits: []sim.DepositPlacement{},
		}
		for _, tree := range props.Trees {
			if scope[sim.TileKey(tree.TileCoord)] {
				scoped.Trees = append(scoped.Trees, tree)
			}
		}
		for _, rock := range props.Rocks {
			if scope[sim.TileKey(rock.TileCoord)] {
				scoped.Rocks = append(scoped.Rocks, rock)
			}
		}
		for _, deposit := range props.Deposits {
			if scope[sim.TileKey(deposit.TileCoord)] {
				scoped.Deposits = append(scoped.Deposits, deposit)
			}
		}
		w.cachedScopedProps = scoped
	}
	w.cached = &WorldView{
		Seconds:     time.Seconds,
		Speed:       time.Speed,
		Clock:       clock,
		Grid:        grid,
		Expansion:   expansionState.Direction,
		Parcels:     expansionState.Parcels,
		Tiles:       tiles,
		Props:       w.cachedScopedProps,
		Fish:        fish,
		Sites:       siteViews,
		CaravanPost: postCoord,
		Caravan:     caravanView,
		Trade: TradeView{
			Reason:    reason,
			Offer:     offer,
			Orders:    orderViews,
			Buy:       buyOffer,
			FreeSpace: freeSpace,
			Tech:      TechView{Owned: tradeOwned, Offers: tradeOffers},
		},
		Plantings:    plantingViews,
		Fields:       w.cachedFields,
		FieldSlots:   w.cachedFieldSlots,
		Roads:        *roads,
		StoneRoads:   sim.StoneRoadsOf(tradeOwned),
		Villagers:    *villagers,
		VillageSpots: w.cachedSpots,
		Population:   sim.PopulationCount{People: len(*villagers), Working: working, Jobs: jobs},
		VillagersOut: sim.VillagersOutAt(clock.Hours) || festivalHolding,
		Meal:         MealView{MealTally: consumption.Last.MealTally, At: consumption.Last.At},
		MealChoices:  mealPlan.Choices,
		Town: TownView{
			Daily:      sim.DailyConsumptionOf(len(*villagers), finishedBuildings, winterNow, experience.State.Age, omenFuelRate),
			WinterDays: winterDays,
			Winter:     sim.WinterConsumptionOf(len(*villagers), finishedBuildings, winterDays, experience.State.Age, omenFuelRate),
		},
		Experience: sim.ExperienceViewOf(experience.State, experienceUnlocks, experience.Notices),
		CampUpgrade: sim.CampUpgradeBlock(
			tiles,
			*sites,
			w.cachedFieldSlots,
			derivedStorage,
			experience.State.Value,
			time.Seconds,
			postCoord,
		),
		Storage:        derivedStorage,
		ResourceTrends: store.Trends,
		Stores:         derivedStores,
		Supplies:       suppliesState.Homes,
		Snow:           sim.SnowCoverStamp{Seed: grid.Seed, Year: viewCal.Year, Level: snowCoverState.Level},
		CityGoal:       cityGoal,
		Goal:           goalView,
		Chronicle:      chronicleView,
		Founded:        foundedView,
		Festival:       festivalView,
		Omen:           OmenView{ID: omenID, Season: omenSeason, Active: omenSeason == viewCal.Season},
		Petition:       petitionView,
		Homes:          HomesOf(*sites, *villagers),
		Guests:         GuestViewOf(arrivalsState, *sites, time.Seconds),
		SelectedVillager: SelectedVillagerOf(
			*villagers, *sites, inputState.SelectVillager,
			petitionState.Current, suppliesState.Homes, experience.State.Age,
		),
		GreatCampUpgrade: sim.GreatCampUpgradeBlock(
			tiles, *sites, w.cachedFieldSlots, derivedStorage,
			experience.State.Value, time.Seconds, postCoord,
		),
	}
	w.cachedInputs = inputs
	return w.cached
}
