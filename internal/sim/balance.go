package sim

import "math"

// 数值表（TS core/balance 1:1）：调平衡会改的数字都住这里。
// 算法内部阈值/盐值/评分留在各自模块。单位写进名字：游戏秒 *GameSeconds，
// 现实秒 *Seconds。只产出数据。

// —— 时间 ——

// GameSecondsPerRealSecond 是 1× 下现实 1 秒推进的游戏秒数。
const GameSecondsPerRealSecond = 10 * 60

// DayGameSeconds 是一天的秒数（时钟读数按它回绕）。
const DayGameSeconds = 24 * 3600

// DaysPerSeason 是一季的天数。
const DaysPerSeason = 5

// StartGameSeconds 是开局时刻（08:00）。
const StartGameSeconds = 8 * 3600

// —— 建造 ——

// VillagersPerHome 是一座住址住的人数。
const VillagersPerHome = 4

// WorkHours 是工作时段（游戏小时，左闭右开；start > end 跨零点；相等不工作）。
type WorkHours struct {
	Start int
	End   int
}

// BuildSpec 是一座建筑的建造参数（覆盖半径/工人/仓储/住房/费用/工时）。
type BuildSpec struct {
	StageGameSeconds int
	Coverage         int // 服务半径（六边格数）；0 = 无
	Jobs             int // 动工所需工人；0 = 不需要
	Storage          int // 仓储上限（四资源合计）；0 = 不能收货
	Housing          int // 住几个人；0 = 不住人
	Cost             map[string]int
	WorkHours        *WorkHours
}

// VillagersPerHome 的共用规格：营地与居住营地。
var CampBuildSpec = BuildSpec{
	StageGameSeconds: 10 * 60,
	Storage:          600,
	Housing:          VillagersPerHome,
}

// BuildSpecs 是各建筑的建造参数（P2.3 起被 construction 使用）。
var BuildSpecs = map[string]BuildSpec{
	"base-camp": CampBuildSpec,
	// v0.4.0：grand-camp housing 4→8（升级送 4 闲人后仍住得下）——⑩ 漏翻，语料首照（grand-camp 进对拍）即抓到
	"grand-camp": {StageGameSeconds: 30 * 60, Storage: 600, Housing: VillagersPerHome + CampUpgradePop},
	// 大帐（建镇）：3 格大营，住 3×VillagersPerHome（v0.4.0；grand-camp 的 housing 4→8 同批换代归 ⑩）
	"great-camp":  {StageGameSeconds: 30 * 60, Storage: 600, Housing: 3 * VillagersPerHome},
	"lumber-camp": {StageGameSeconds: 30 * 60, Coverage: 4, Jobs: 2, Cost: map[string]int{"wood": 20}},
	"timber-camp": {StageGameSeconds: 30 * 60, Coverage: 4, Jobs: 2},
	"sawmill":     {StageGameSeconds: 30 * 60, Jobs: 3, Cost: map[string]int{"wood": 60, "stone": 20}},
	"quarry":      {StageGameSeconds: 30 * 60, Coverage: 4, Jobs: 2, Cost: map[string]int{"wood": 40}},
	// 采石场升上来的两格版：只从升级来，不写建造费用
	"stone-yard": {StageGameSeconds: 30 * 60, Coverage: 4, Jobs: 2},
	"iron-mine":  {StageGameSeconds: 30 * 60, Coverage: 4, Jobs: 2, Cost: map[string]int{"wood": 100, "stone": 20}},
	"clay-pit":   {StageGameSeconds: 30 * 60, Coverage: 4, Jobs: 2, Cost: map[string]int{"wood": 80, "stone": 20}},
	"fishery":    {StageGameSeconds: 30 * 60, Coverage: 1, Jobs: 2, Cost: map[string]int{"wood": 20}},
	"warehouse":  {StageGameSeconds: 30 * 60, Jobs: 1, Storage: 1200, Cost: map[string]int{"wood": 50, "stone": 10}},
	"market":     {StageGameSeconds: 30 * 60, Jobs: 2, Cost: map[string]int{"wood": 80, "stone": 20}},
	"smokehouse": {StageGameSeconds: 30 * 60, Jobs: 2, Cost: map[string]int{"wood": 60, "stone": 10}},
	// 砖窑：Bricks 科技解锁才进菜单；2 木 + 2 黏土烧 1 砖
	"brick-kiln": {StageGameSeconds: 30 * 60, Jobs: 3, Cost: map[string]int{"wood": 100, "clay": 50, "stone": 50}},
	// 工坊：Tool forge 科技解锁才进菜单；2 木 + 2 金属打 1 件工具
	"workshop":   {StageGameSeconds: 30 * 60, Jobs: 3, Cost: map[string]int{"wood": 120, "stone": 60, "metal": 60}},
	"plantation": {StageGameSeconds: 30 * 60, Jobs: 2, Cost: map[string]int{"wood": 30, "stone": 10}},
	"residence":  {StageGameSeconds: 30 * 60, Housing: VillagersPerHome, Cost: map[string]int{"wood": 40}},
	// 住宅升上来的两格版：只从升级来，不写建造费用；两格两批床位
	"stone-residence": {StageGameSeconds: 30 * 60, Housing: VillagersPerHome * 2},
	"migrant-camp": {
		StageGameSeconds: 30 * 60,
		Storage:          600,
		Housing:          VillagersPerHome,
		Cost:             map[string]int{"wood": 120},
	},
}

// ResidenceUpgradeCost 是住宅升级成石造住宅的费用（TS RESIDENCE_UPGRADE_COST）。
var ResidenceUpgradeCost = map[string]int{"wood": 50, "stone": 50}

func withStage(spec BuildSpec, seconds int) BuildSpec {
	spec.StageGameSeconds = seconds
	return spec
}

// BuildStageCount 是施工段数（地基、骨架；建成是第三态）。
const BuildStageCount = 2

// CampUpgradeCost 是营地升级成 grand camp 的费用。
var CampUpgradeCost = map[string]int{"wood": 100, "stone": 20, "food": 200}

// CampUpgradePop 是营地升级给的闲人人口。
const CampUpgradePop = 4

// —— 科技 ——

// TechSpec 是一张科技卡。（TS v0.4.8 无 buyable 标志：列着的卡就可买。）
type TechSpec struct {
	ID   string
	Cost []ResourceCost
}

// ResourceCost 是一笔资源费用。
type ResourceCost struct {
	Kind   string
	Amount float64
}

// ProcessRecipe 是加工配方：出 1 件产品吃哪些原料各几份（TS ProcessRecipe）。
type ProcessRecipe struct {
	Output string
	Inputs map[string]float64
}

// TechSpecs 是 Trade Dock 下方三张科技卡（顺序即展示顺序）。
var TechSpecs = []TechSpec{
	{ID: "tree-planting", Cost: []ResourceCost{{"wood", 100}, {"coin", 30}}},
	{ID: "corn", Cost: []ResourceCost{{"food", 100}, {"coin", 30}}},
	{ID: "tax", Cost: []ResourceCost{{"coin", 80}}},
}

// Age3TechSpecs 是 AGE III 的科技卡（v0.4.8 数值表）：八张常规卡 + land1。
// 7B.1 先落表供 land1 拓土试用，商队抽卡与经验上限在 7B.2 接上。
var Age3TechSpecs = []TechSpec{
	{ID: "cabbage-head", Cost: []ResourceCost{{"food", 200}, {"coin", 50}}},
	{ID: "wheat-ear", Cost: []ResourceCost{{"food", 300}, {"coin", 60}}},
	{ID: "stone-residence", Cost: []ResourceCost{{"wood", 300}, {"stone", 50}, {"coin", 100}}},
	{ID: "bricks", Cost: []ResourceCost{{"clay", 300}, {"stone", 50}, {"coin", 100}}},
	{ID: "dig-stone", Cost: []ResourceCost{{"wood", 200}, {"stone", 100}, {"coin", 100}}},
	{ID: "tool-forge", Cost: []ResourceCost{{"wood", 300}, {"metal", 100}, {"coin", 120}}},
	{ID: "machinery", Cost: []ResourceCost{{"coin", 600}}},
	{ID: "stone-roads", Cost: []ResourceCost{{"stone", 300}, {"brick", 80}, {"coin", 300}}},
	{ID: "land1", Cost: []ResourceCost{{"coin", 400}}},
}

// TechSpecOf 按 id 找科技卡（两批合起来找，v0.4.8）。
func TechSpecOf(id string) *TechSpec {
	for i := range TechSpecs {
		if TechSpecs[i].ID == id {
			return &TechSpecs[i]
		}
	}
	for i := range Age3TechSpecs {
		if Age3TechSpecs[i].ID == id {
			return &Age3TechSpecs[i]
		}
	}
	return nil
}

// TechCardSlots 是商店科技区的栏位数（TS TECH_CARD_SLOTS）。
const TechCardSlots = 3

// TechCardSlotsOf 是商店科技卡的栏位：按当前纪元从还没买的卡里随机抽，
// AGE III 的 land1 没买必占一栏；rand 可注入（TS techCardSlots）。
func TechCardSlotsOf(age int, owned []string, rand func() float64) []*TechSpec {
	pool := TechSpecs
	if age >= 3 {
		pool = Age3TechSpecs
	}
	cards := []*TechSpec{}
	for i := range pool {
		if !containsString(owned, pool[i].ID) {
			cards = append(cards, &pool[i])
		}
	}
	for i := len(cards) - 1; i > 0; i-- {
		j := int(math.Floor(rand() * float64(i+1)))
		cards[i], cards[j] = cards[j], cards[i]
	}
	var land *TechSpec
	for _, card := range cards {
		if card.ID == "land1" {
			land = card
			break
		}
	}
	ordered := []*TechSpec{}
	if land != nil {
		ordered = append(ordered, land)
	}
	for _, card := range cards {
		if card != land {
			ordered = append(ordered, card)
		}
	}
	if len(ordered) > TechCardSlots {
		ordered = ordered[:TechCardSlots]
	}
	return ordered
}

func containsString(items []string, target string) bool {
	for _, item := range items {
		if item == target {
			return true
		}
	}
	return false
}

// MachineryProductionMultiplier 是机械科技：全部生产（采集 / 加工 / 种植园）效率倍率。
const MachineryProductionMultiplier = 1.1

// 住址工具架与仓库小车（v0.4.8）
const (
	HomeSupplyCapacity               = 3
	HomeSupplyBonus                  = 0.05
	HomeSupplyDecayPerDay            = 2
	HomeSupplyDecayHour              = 3
	WarehouseDispatchStartHour       = 9
	WarehouseDispatchEndHour         = 18
	WarehouseDeliveryRadius          = 48
	WarehouseDeliveryStopGameSeconds = 30 * 60
)

// HomeSupplyKinds 是住址工具架支持的资源种类（顺序即补货优先顺序）。
var HomeSupplyKinds = []string{"plank", "brick", "tools"}

// 植树与税收参数。
const (
	PlantingIntervalGameDays = 5
	PlantingSparseGameDays   = 8
	PlantingDenseGameDays    = 12

	TaxPeoplePerGroup = 5
	TaxCoinsPerGroup  = 2
	TaxSettleHour     = 12
)

// —— 地块 ——

// GridCols / GridRows 是网格尺寸（32 列 × 40 行）。
const (
	GridCols = 32
	GridRows = 40
)

// DefaultMapSeed 是缺省地图种子（打开永远同一张图）。
const DefaultMapSeed = 20261113

// ExpansionSalt 是第二块地方向摇的盐值（v0.4.8，TS core/balance.EXPANSION_SALT）。
const ExpansionSalt uint32 = 0x243f6a88

// —— 密度 ——

// TreesPerTile 是一格摆几棵树：[下限, 上限] 闭区间。
var TreesPerTile = map[TreeCover][2]int{
	"dense":  {3, 5},
	"sparse": {2, 3},
}

// RocksPerTile 是一格摆几块石头；没登记的地形不摆。
var RocksPerTile = map[Terrain][2]int{
	"rocky":  {2, 4},
	"gravel": {1, 2},
}

// IsStoneTerrain 报告石头地形：rocky / gravel（TS isStoneTerrain）。
func IsStoneTerrain(t Terrain) bool {
	_, ok := RocksPerTile[t]
	return ok
}

// —— 林地 / 石滩 / 内湖的构成 ——

const (
	LandPerPatch   = 90
	ForestPatchMin = 5
	ForestPatchMax = 16
	FlatShareMin   = 0.25 // 白色空地占比下限
	FlatShareMax   = 0.32 // 白色空地占比上限
)

// StoneTiles 是石滩总格数区间。
var StoneTiles = [2]int{25, 35}

// LakeTiles 是内湖总格数区间。
var LakeTiles = [2]int{20, 40}

// —— 资源 ——

// WoodPerTree 是每棵树的木头量区间。
var WoodPerTree = [2]int{60, 80}

// StonePerRock 是每块石头的石头量区间。
var StonePerRock = [2]int{200, 240}

// ClayPerDeposit / IronOrePerDeposit 是每格矿点的可采量区间（闭区间，v0.4.8）。
var ClayPerDeposit = [2]int{144, 320}
var IronOrePerDeposit = [2]int{320, 768}

// FishPerTile 是一格鱼的上限区间（deeplake 翻两倍体现在区间表里）。
var FishPerTile = map[Terrain][2]int{
	"lake":     {100, 200},
	"deeplake": {200, 400},
}

// FishRecoverGameSeconds 是鱼每恢复 1 点要的游戏秒数（2 小时）。
const FishRecoverGameSeconds = 2 * 3600

// DefaultResources 是开局存量。
var DefaultResources = map[string]int{
	"wood": 65, "stone": 0, "food": 120, "fish": 0,
	"plank": 0, "smoked-fish": 0, "coin": 0,
	"clay": 0, "brick": 0, "metal": 0, "tools": 0,
}

// DefaultPopulation 是人口栏默认值。
var DefaultPopulation = PopulationCount{People: 0, Working: 0, Jobs: 0}

// PopulationCount 是人口栏的三个数。
type PopulationCount struct {
	People  int
	Working int
	Jobs    int
}

// 村民作息与移速。
const (
	VillagerDayStartHour = 8
	VillagerDayEndHour   = 18

	VillagerTileGameSeconds       = 15 * 60
	VillagerWorkWalkMultiplier    = 2
	VillagerCartWalkMultiplier    = 1.5
	VillagerMealGameSeconds       = 12 * 3600
	VillagerWinterMealGameSeconds = 8 * 3600
	VillagerFuelGameSeconds       = 8 * 3600
	VillagerMealSettleGameSeconds = 60 * 60
	SmokedFishMealValue           = 3
)

// CaravanTileGameSeconds 是商队步行一格的游戏秒数。
var CaravanTileGameSeconds = VillagerTileGameSeconds * VillagerCartWalkMultiplier

// CaravanArrive / CaravanDepart 是商队出没时刻。
var (
	CaravanArrive = CaravanClock{Season: "spring", Day: 2, Hour: 10}
	CaravanDepart = CaravanClock{Season: "autumn", Day: 4, Hour: 16}
)

// CaravanClock 是商队日历时刻。
type CaravanClock struct {
	Season string
	Day    int
	Hour   int
}

// CaravanCampHour 是出场当天扎营钟点。
const CaravanCampHour = 18

// TradeOfferCount 是商队一次开几种卖单。
const TradeOfferCount = 6

// TradeSpec 是一行卖单的规格。
type TradeSpec struct {
	Kind string
	Lot  int
	Band [2]int
}

// TradeSpecs 是能卖给商队的资源。
var TradeSpecs = []TradeSpec{
	{"wood", 20, [2]int{2, 4}},
	{"stone", 20, [2]int{3, 5}},
	{"food", 20, [2]int{2, 3}},
	{"fish", 20, [2]int{2, 3}},
	{"plank", 10, [2]int{5, 8}},
	{"smoked-fish", 10, [2]int{4, 6}},
	{"clay", 20, [2]int{4, 6}},
	{"brick", 10, [2]int{10, 16}},
	{"metal", 20, [2]int{4, 6}},
	{"tools", 10, [2]int{10, 16}},
}

// DefaultWorkHours 是没单独配工时的建筑的作息。
var DefaultWorkHours = WorkHours{Start: VillagerDayStartHour, End: VillagerDayEndHour}

// WorkHoursOf 返回建筑的工作时段（没配就用默认）。
func WorkHoursOf(building string) WorkHours {
	if spec, ok := BuildSpecs[building]; ok && spec.WorkHours != nil {
		return *spec.WorkHours
	}
	return DefaultWorkHours
}

// —— 经验 ——

const (
	ExperienceMax = 100
	// ExperienceAge2Max 是 AGE II 的起始经验上限：进 AGE II 时的上限，条的压暗区从这里开始。
	ExperienceAge2Max = 20
	// ExperienceAgeStartMax 是 AGE II / III 进入时的起始经验上限（v0.4.8 对齐 TS 名称）。
	ExperienceAgeStartMax = 20
	// ExperienceAge2UnlockCap 是 AGE II 每解锁一项（市场 / 三张科技）抬的上限。
	ExperienceAge2UnlockCap = 20
	// ExperienceUnlockCap 是 AGE II 每解锁一项抬的上限（旧名保留）。
	ExperienceUnlockCap = 20
	// ExperienceAge3UnlockCap 是 AGE III 每买一张常规科技抬的上限。
	ExperienceAge3UnlockCap = 10
	// ExperienceUnlockGain 是 AGE II / III 每解锁一项给的经验。
	ExperienceUnlockGain = 10

	ExperienceSettleHour  = 4
	ExperienceDailyGain   = 3
	ExperienceCampGain    = 20
	ExperienceStarveHours = 6
	ExperienceUpkeepHours = 12
)

// —— 采集与加工（P2.3 起被 harvest 等使用） ——

const (
	GatherCapacity = 100

	LumberGatherGameSecondsWork = 60 * 60
	LumberGatherGameSecondsIdle = 2 * 60 * 60
	GatherBubblePoints          = 4

	QuarryGatherGameSecondsWork = 2 * 60 * 60
	QuarryGatherGameSecondsIdle = 4 * 60 * 60

	FisheryGatherGameSecondsWork = 60 * 60
	FisheryGatherGameSecondsIdle = 2 * 60 * 60

	CropGrowGameSeconds   = 18 * 60 * 60
	CropSproutGameSeconds = 6 * 60 * 60

	SawmillProcessGameSecondsWork = 3 * 60 * 60
	SawmillProcessGameSecondsIdle = 6 * 60 * 60
	SawmillRawCapacity            = 20
	SawmillFetchAt                = 10
	SawmillFetchAmount            = 10

	SmokehouseProcessGameSecondsWork = 3 * 60 * 60
	SmokehouseProcessGameSecondsIdle = 6 * 60 * 60
	SmokehouseRawCapacity            = 20
	SmokehouseFetchAt                = 10
	SmokehouseFetchAmount            = 10

	CartLoad                 = 10
	CartDepartJitter         = 2
	CART_DELIVERY_MAX_EDGES  = 48
	PLANTATION_CART_LOAD     = 20
	STONE_PIT_FRACTION       = 15
	STONE_ROAD_SPEED         = 1.2
	ROAD_SHORTCUT_MIN_SAVED  = 3
	ROAD_SHORTCUT_RATIO      = 1.5
	ROAD_SHORTCUT_MAX_LENGTH = 10
	ROAD_SHORTCUT_SPUR_RATIO = 2
	// 推车每格的游戏秒：推车按闲逛的 1.5 倍速度走。
	CART_EDGE_GAME_SECONDS = float64(VillagerTileGameSeconds) / VillagerCartWalkMultiplier
	// 派工挑人的分数：距离 60% + 特质 40%，低者先上。
	VILLAGER_PICK_DISTANCE_WEIGHT = 0.6
	VILLAGER_PICK_TRAIT_WEIGHT    = 0.4
	// 资源趋势净速率死区（点/游戏小时）。
	TREND_RATE_DEADBAND = 0.3
	COIN_TREND_DEADBAND = 0.01

	BRICK_KILN_PROCESS_GAME_SECONDS_WORK = SmokehouseProcessGameSecondsWork * 1.5
	BRICK_KILN_PROCESS_GAME_SECONDS_IDLE = SmokehouseProcessGameSecondsIdle * 1.5
	WORKSHOP_PROCESS_GAME_SECONDS_WORK   = BRICK_KILN_PROCESS_GAME_SECONDS_WORK
	WORKSHOP_PROCESS_GAME_SECONDS_IDLE   = BRICK_KILN_PROCESS_GAME_SECONDS_IDLE
)

// CartLoadOf 是这座产地一车装多少点：种植园 20、其余 10（TS cartLoadOf）。
func CartLoadOf(building string) float64 {
	if building == "plantation" {
		return PLANTATION_CART_LOAD
	}
	return CartLoad
}

// —— 种植园的田（作物规格） ——

// CropSpec 是一种作物的规格：一茬产量区间、每小时采摘量与生长快慢。
type CropSpec struct {
	YieldMin       float64
	YieldMax       float64
	HarvestPerHour float64
	// GrowGameSeconds 是从种下到熟的游戏秒；SproutGameSeconds 是播种态到成长态的分界。
	GrowGameSeconds   float64
	SproutGameSeconds float64
}

// BerrySpec 是莓果的数值：所有作物的基准。
var BerrySpec = CropSpec{
	YieldMin: 30, YieldMax: 60, HarvestPerHour: 4,
	GrowGameSeconds: CropGrowGameSeconds, SproutGameSeconds: CropSproutGameSeconds,
}

// CornMultiplier 是玉米的加成：产量与采摘速度都是莓果的 1.5 倍。
const CornMultiplier float64 = 1.5

// CornSpec 是玉米的数值：按倍率从莓果派生，生长快慢与莓果一样。
// TS 用 Math.round（半数向 +∞）取整产量区间——45 / 90 恰为整数，仍照 JS 语义走 jsRound。
var CornSpec = CropSpec{
	YieldMin:          jsRound(BerrySpec.YieldMin * CornMultiplier),
	YieldMax:          jsRound(BerrySpec.YieldMax * CornMultiplier),
	HarvestPerHour:    BerrySpec.HarvestPerHour * CornMultiplier,
	GrowGameSeconds:   BerrySpec.GrowGameSeconds,
	SproutGameSeconds: BerrySpec.SproutGameSeconds,
}

const (
	CabbageYieldMultiplier float64 = 0.8
	CabbageSpeedMultiplier float64 = 1.2
	WheatYieldMultiplier   float64 = 2
	WheatHarvestMultiplier float64 = 1.5
	WheatGrowMultiplier    float64 = 0.8
)

// CabbageSpec 是包菜的数值：产量 0.8 倍，生长与采摘都是 1.2 倍速。
var CabbageSpec = CropSpec{
	YieldMin:          jsRound(BerrySpec.YieldMin * CabbageYieldMultiplier),
	YieldMax:          jsRound(BerrySpec.YieldMax * CabbageYieldMultiplier),
	HarvestPerHour:    BerrySpec.HarvestPerHour * CabbageSpeedMultiplier,
	GrowGameSeconds:   BerrySpec.GrowGameSeconds / CabbageSpeedMultiplier,
	SproutGameSeconds: BerrySpec.SproutGameSeconds / CabbageSpeedMultiplier,
}

// WheatSpec 是小麦的数值：产量 2 倍、采摘 1.5 倍速、生长 0.8 倍速。
var WheatSpec = CropSpec{
	YieldMin:          jsRound(BerrySpec.YieldMin * WheatYieldMultiplier),
	YieldMax:          jsRound(BerrySpec.YieldMax * WheatYieldMultiplier),
	HarvestPerHour:    BerrySpec.HarvestPerHour * WheatHarvestMultiplier,
	GrowGameSeconds:   BerrySpec.GrowGameSeconds / WheatGrowMultiplier,
	SproutGameSeconds: BerrySpec.SproutGameSeconds / WheatGrowMultiplier,
}

// CropSpecs 是每种作物的数值：结算按作物查这张表。
var CropSpecs = map[string]CropSpec{
	"berry":   BerrySpec,
	"corn":    CornSpec,
	"cabbage": CabbageSpec,
	"wheat":   WheatSpec,
}

// DefaultPlantationCrop 是新种植园默认种什么。
const DefaultPlantationCrop CropId = "berry"

// —— 特质与心情（v0.4.0，TS core/balance 的 TRAIT_*/MOOD_*）——

// TraitID 是特质 id：每人一档，按外貌种子摇（TraitOf），现算不入档。
type TraitID = string

// TraitSpec 是特质规格：Buildings 是对口建筑（伐木场与 timber camp 同待遇），空 = 不对口。
type TraitSpec struct {
	ID        TraitID
	Buildings []PlaceableBuilding
	MoodBase  float64
}

// TraitSpecs 是六种特质（TS TRAIT_SPECS，表序 = 摇取下标序）。
var TraitSpecs = []TraitSpec{
	{ID: "fisher", Buildings: []PlaceableBuilding{"fishery"}, MoodBase: 60},
	{ID: "axer", Buildings: []PlaceableBuilding{"lumber-camp", "timber-camp"}, MoodBase: 60},
	{ID: "mason", Buildings: []PlaceableBuilding{"quarry", "stone-yard"}, MoodBase: 60},
	{ID: "green-thumb", Buildings: []PlaceableBuilding{"plantation"}, MoodBase: 60},
	{ID: "handy", Buildings: []PlaceableBuilding{"sawmill", "smokehouse"}, MoodBase: 60},
	{ID: "optimist", Buildings: []PlaceableBuilding{}, MoodBase: 70},
}

// TraitMatchBonus 是对口加成（TS TRAIT_MATCH_BONUS）。
const TraitMatchBonus = 1.25

// —— 心情（TS MOOD_*）——
const (
	MoodBase        = 60.0  // 基准线兜底（乐天走 TraitSpecs.MoodBase）
	MoodMatchBonus  = 10.0  // 对当前工作对口，基准线再抬这么多
	MoodDrop        = 6.0   // 缺额一小时扣多少：没吃到与没烧到两项各自乘比例、可叠加
	MoodRecoverUp   = 2.0   // 不缺的小时：低于基准抬这么多
	MoodRecoverDown = 1.0   // 不缺的小时：高于基准扣这么多
	MoodLow         = 20.0  // 想走线：心情不高于它就是想走档
	MoodRateFloor   = 0.5   // 心情系数谷底
	MoodRateSpan    = 120.0 // 心情系数跨度
	MoodRateCeil    = 1.25  // 心情系数天花板
	MoodJitterAmp   = 1.0   // 每人每拍的心情抖动上限（TS MOOD_JITTER）
)

// VillagerDepartureGameSeconds 挂进想走档多久才离乡：满 48 游戏小时后第一个 08:00 走人。
const VillagerDepartureGameSeconds = 48 * 3600

// GuestWaitGameSeconds 门外新人等答复的窗口：超时按请回走人。
const GuestWaitGameSeconds = 24 * 3600

// 年景的柴火乘数（TS OMEN_FUEL_*）：暖冬少烧、严冬多备。
const (
	OmenFuelWarm  = 0.7
	OmenFuelHarsh = 1.3
)

// —— 节庆（v0.4.0，TS core/balance 的 FESTIVAL_*）——
const (
	FestivalDay          = 4   // 每年过节的日子：夏 / 秋随机那一季的第 4 天
	FestivalHour         = 18  // 开席钟点（也是确认截止的提前量）
	FestivalEndHour      = 24  // 散场钟点
	FestivalFood         = 3   // 盛办：每人这么多份口粮
	FestivalFuel         = 2   // 盛办：每人这么多木柴
	FestivalCoinRateLow  = 1.0 // 盛办人均金币费率带下限
	FestivalCoinRateHigh = 1.5 // 盛办人均金币费率带上限
	FestivalCoinSalt     = 7457
	FestivalMood         = 40.0  // 开席那一刻全镇每人心情
	FestivalMoodMissed   = -10.0 // 该办没办：截止前没确认，全镇每人心情
	FestivalXP           = 4     // 办成的经验
	FestivalMarketRate   = 1.5   // 赶集：商队在场的节当天，卖价 ×它（向上取整）
)

// —— 请愿（v0.4.0，TS core/balance 的 PETITION_*）——
const (
	PetitionHour             = 9                  // 提出钟点
	PetitionFirstGameSeconds = DayGameSeconds     // 首条请愿：开局满 1 天
	PetitionGapGameSeconds   = 6 * DayGameSeconds // 两条之间的间隔
	PetitionLifeGameSeconds  = 3 * DayGameSeconds // 愿望的有效期
	PetitionXP               = 6                  // 实现给的经验
	PetitionMood             = 5.0                // 实现给提的人的心情
	PetitionFailMood         = -10.0              // 落空给提的人的心情
)

// —— 里程碑（v0.4.0，TS core/balance 的 MILESTONE_SPECS 系）——

// MilestoneSpec 是一张里程碑：属于哪个纪元的那一列、达成给多少经验；数量类的带门槛。
type MilestoneSpec struct {
	ID        string
	Age       int
	XP        int
	Target    float64 // 0 = 非数量类（TS optional target）
	HasTarget bool
}

// MilestoneID 是里程碑 id（TS MilestoneId = 表里 id 的字面量联合）。
type MilestoneID = string

// MilestoneSpecs 是二十八张里程碑，顺序就是目标条的引导顺序（TS MILESTONE_SPECS，v0.4.16 按生产线路重排 AGE III 十条）。
var MilestoneSpecs = []MilestoneSpec{
	{ID: "lumber-camp", Age: 1, XP: 4},
	{ID: "first-delivery", Age: 1, XP: 2},
	{ID: "quarry", Age: 1, XP: 4},
	{ID: "fishery", Age: 1, XP: 4},
	{ID: "plantation", Age: 1, XP: 4},
	{ID: "warehouse", Age: 1, XP: 4},
	{ID: "residence", Age: 1, XP: 4},
	{ID: "wood-stock", Age: 1, XP: 4, Target: 150, HasTarget: true},
	{ID: "winter-stock", Age: 1, XP: 6},
	{ID: "winter-clean", Age: 1, XP: 6},
	{ID: "sawmill", Age: 2, XP: 4},
	{ID: "smokehouse", Age: 2, XP: 4},
	{ID: "first-trade", Age: 2, XP: 4},
	{ID: "plank-stock", Age: 2, XP: 3, Target: 20, HasTarget: true},
	{ID: "smoked-stock", Age: 2, XP: 3, Target: 20, HasTarget: true},
	{ID: "people-grown", Age: 2, XP: 4, Target: 16, HasTarget: true},
	{ID: "coin-purse", Age: 2, XP: 4, Target: 100, HasTarget: true},
	{ID: "grand-festival", Age: 2, XP: 4, Target: 1, HasTarget: true},
	{ID: "new-land", Age: 3, XP: 4},
	{ID: "migrant-camp", Age: 3, XP: 3},
	{ID: "clay-pit", Age: 3, XP: 3},
	{ID: "iron-mine", Age: 3, XP: 3},
	{ID: "brick-kiln", Age: 3, XP: 4},
	{ID: "workshop", Age: 3, XP: 4},
	{ID: "brick-stock", Age: 3, XP: 4, Target: 40, HasTarget: true},
	{ID: "tool-stock", Age: 3, XP: 4, Target: 30, HasTarget: true},
	{ID: "stone-residence", Age: 3, XP: 4},
	{ID: "machinery", Age: 3, XP: 6},
}

// CityGoalPopulation 是建城收尾要求的最低人口。
const CityGoalPopulation = 30

// —— 积雪 ——

const (
	SnowMax          = 0.2
	SnowAccumPerHour = 0.01
	SnowMeltPerHour  = 0.03
)

// —— 商队买入与订单（v0.4.0，TS core/balance 的 TRADE_BUY_*/ORDER_*）——
const (
	TradeBuyRate   = 2 // 买入价 = 卖价上限 ×它 + TradeBuyMarkup
	TradeBuyMarkup = 1
	OrderItemMin   = 2 // 一张组合单 2~3 项货
	OrderItemMax   = 3
	OrderDaysMin   = 8 // 每项的量 = 日产 × 8~15 天
	OrderDaysMax   = 15
	OrderPriceRate = 2 // 订单一口价 = 各项按卖价上限 ×它合计
	OrderXP        = 5 // 交齐一张订单给多少经验
)

// DailyOutput 是一条产线的日产量估算（订单估量用）：木 / 鱼 / 石各一座场、
// 食一个种植园、加工品一座坊；金币不算货（TS DAILY_OUTPUT）。
var DailyOutput = map[string]float64{
	"wood":        17,
	"stone":       8.5,
	"food":        40,
	"fish":        17,
	"plank":       5.7,
	"smoked-fish": 5.7,
	"coin":        0,
	"clay":        17,
	"brick":       3.8,
	"metal":       8.5,
	"tools":       3.8,
}

// —— 地形四档（v0.4.0，TS core/balance 的 TerrainKind/TERRAIN_PROFILES）——

// TerrainKind 是地形档 id：进存档与 ?terrain=（TS TerrainKind）。
type TerrainKind = string

// 四档的摆序（New Game 四选一）。
var TerrainKinds = []TerrainKind{"standard", "forest", "lake", "stone"}

// DefaultTerrain 是缺省档：旧档没有 / 认不出都按标准读。
const DefaultTerrain TerrainKind = "standard"

// IsTerrainKind 这个 id 认不认识：存档 / query 校验用。
func IsTerrainKind(value string) bool {
	for _, kind := range TerrainKinds {
		if kind == value {
			return true
		}
	}
	return false
}

// TerrainProfile 是一档地形的构成参数：林子 = 每片地块数 + 片数夹紧，
// 湖 / 石 = 总格数区间。
type TerrainProfile struct {
	ForestPerPatch float64 // 平均多少个陆地格长一片林子
	ForestPatchMin int     // 林片数的下限 / 上限
	ForestPatchMax int
	LakeTiles      [2]int // 内湖总格数区间
	StoneTiles     [2]int // 石滩总格数区间
}

// TerrainProfiles 是四档地形的构成（TS TERRAIN_PROFILES；标准档就是现状，
// 多林 / 多湖 / 多石把对应那组 ×1.4 写死）。
var TerrainProfiles = map[TerrainKind]TerrainProfile{
	"standard": {ForestPerPatch: 90, ForestPatchMin: 5, ForestPatchMax: 16, LakeTiles: [2]int{20, 40}, StoneTiles: [2]int{25, 35}},
	"forest":   {ForestPerPatch: 64, ForestPatchMin: 7, ForestPatchMax: 22, LakeTiles: [2]int{20, 40}, StoneTiles: [2]int{25, 35}},
	"lake":     {ForestPerPatch: 90, ForestPatchMin: 5, ForestPatchMax: 16, LakeTiles: [2]int{28, 56}, StoneTiles: [2]int{25, 35}},
	"stone":    {ForestPerPatch: 90, ForestPatchMin: 5, ForestPatchMax: 16, LakeTiles: [2]int{20, 40}, StoneTiles: [2]int{35, 49}},
}

// OmenAutumnRainGather 是秋雨压木石的采集 / 伐木倍率（v0.4.0 OMEN_AUTUMN_RAIN_GATHER）。
const OmenAutumnRainGather = 0.8

// OmenColdSpringGrow 是倒春寒的生长倍率（v0.4.0 OMEN_COLD_SPRING_GROW）。
const OmenColdSpringGrow = 1.2

// OmenFishBoomRate / OmenFishFamineRate 是鱼汛 / 鱼荒的鱼恢复倍率（v0.4.8 OMEN_FISH_*）。
const (
	OmenFishBoomRate   = 1.5
	OmenFishFamineRate = 0.7
)

// GreatCampUpgradeCost 是大营建镇成 3 格大帐的费用：比升营再大一档（v0.4.0）。
var GreatCampUpgradeCost = map[string]int{"wood": 300, "stone": 80, "food": 400, "plank": 80}

// GreatCampUpgradeSeedSalt 是建镇第三格摇号的盐（TS upgrade 的 GREAT_CAMP_UPGRADE_SEED_SALT）。
const GreatCampUpgradeSeedSalt = 6301
