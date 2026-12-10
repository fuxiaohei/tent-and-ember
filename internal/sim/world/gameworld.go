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

// TechView 是科技：已买下的 id 按买下顺序；科技区只显示还没买的那几张。
type TechView struct {
	Owned []string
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
	// Harvest 是建成的伐木场带采集读值；别的建筑没有。
	Harvest *HarvestView
	// Farm 是建成的种植园带田与库存读值。
	Farm *FarmView
	// Process 是建成的锯木厂 / 熏鱼坊带加工读值。
	Process *ProcessView
	// Cart 是有车在路上的伐木场带这一项；场景按它摆推车的人。
	Cart *CartView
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
	grid       sim.MapShape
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
}

// storeViewCache 是 storeViewOf 的失效缓存（TS cachedStoreView）。
type storeViewCache struct {
	state   *sim.StoreState
	camp    *sim.TileCoord
	storage sim.ResourceStock
	stores  []StoreView
}

// resValue 是 TS createGameWorld 里的 required：资源在 NewRuntime 里都注册过，缺了就是接线错了。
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
		capacity, ok := sim.StorageCapacityOf("warehouse")
		if !ok {
			capacity = 0
		}
		stores = append(stores, StoreView{
			Coord:    warehouse.Coord,
			Building: "warehouse",
			Stock:    warehouse.Stock,
			Capacity: capacity,
			Total:    sim.StorageTotal(warehouse.Stock),
		})
	}
	w.cachedStoreView = &storeViewCache{state: state, camp: camp, storage: storage, stores: stores}
	return storage, stores
}

// clearedKeys 是采掉元素的格：和种子底表对差，帧内局部键（TS clearedKeys）。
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
	store := resValue(w.runtime, Storage)
	consumption := resValue(w.runtime, Consumption)
	mealPlan := resValue(w.runtime, MealPlan)
	experience := resValue(w.runtime, Experience)
	tech := resValue(w.runtime, Tech)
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
		store,
		consumption,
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
	tradeOffer := sim.TradeOfferOf(sim.TradeSpecs, grid.Seed, tradeYear, sim.MarketRateAt(time.Seconds, grid.Seed))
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
	// 目标条 / 镇志 / 建镇总结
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
	})
	doneMilestones := map[sim.MilestoneID]bool{}
	for _, entry := range chronicleState.Milestones {
		doneMilestones[entry.ID] = true
	}
	nextMilestone, hasMilestone := sim.NextMilestoneOf(doneMilestones, experience.State.Age)
	var goalView GoalView
	switch {
	case chronicleState.FoundedAt != nil:
		goalView = GoalView{Kind: "founded"}
	case campSite == nil:
		goalView = GoalView{Kind: "camp"}
	case !hasMilestone:
		goalView = GoalView{Kind: "age", Age: &GoalAgeProgress{
			Current: experience.State.Value,
			Target:  sim.ExperienceCapOf(experience.State.Age, sim.Age2Unlocks(*sites, tech)),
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
	tradeOwned := []string{}
	if tech != nil {
		tradeOwned = tech.Owned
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
		var trip *sim.CartTrip
		for j := range *carts {
			if sim.SameCoord(&(*carts)[j].Camp, &site.Coord) {
				trip = &(*carts)[j]
				break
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

	w.cached = &WorldView{
		Seconds:     time.Seconds,
		Speed:       time.Speed,
		Clock:       clock,
		Grid:        grid,
		Tiles:       tiles,
		Props:       props,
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
			Tech:      TechView{Owned: tradeOwned},
		},
		Plantings:    plantingViews,
		Fields:       w.cachedFields,
		FieldSlots:   w.cachedFieldSlots,
		Roads:        *roads,
		Villagers:    *villagers,
		VillageSpots: w.cachedSpots,
		Population:   sim.PopulationCount{People: len(*villagers), Working: working, Jobs: jobs},
		VillagersOut: sim.VillagersOutAt(clock.Hours) || festivalHolding,
		Meal:         MealView{MealTally: consumption.Last.MealTally, At: consumption.Last.At},
		MealChoices:  mealPlan.Choices,
		Town: TownView{
			Daily:      sim.DailyConsumptionOf(len(*villagers), finishedBuildings, winterNow, omenFuelRate),
			WinterDays: winterDays,
			Winter:     sim.WinterConsumptionOf(len(*villagers), finishedBuildings, winterDays, omenFuelRate),
		},
		Experience: sim.ExperienceViewOf(experience.State, sim.Age2Unlocks(*sites, tech), experience.Notices),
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
			petitionState.Current,
		),
		GreatCampUpgrade: sim.GreatCampUpgradeBlock(
			tiles, *sites, w.cachedFieldSlots, derivedStorage,
			experience.State.Value, time.Seconds, postCoord,
		),
	}
	w.cachedInputs = inputs
	return w.cached
}
