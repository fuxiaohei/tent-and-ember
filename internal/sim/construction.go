package sim

import "math"

// construction.go（TS core/construction 1:1）：建造规则——哪一格能落哪一座、
// 落下去之后画到哪一步、朝向是哪一档、服务范围铺到哪儿。
// 世界只存「哪一格、哪一座、什么时候动工」；阶段由当前游戏时间现算，
// 暂停自然冻住、倍率自然快进。只产出数据，不依赖 three / DOM。
//
// 判定顺序即提示优先级（buildBlock / placeBlock 逐条照抄 TS）。

// PlaceableBuildings 是能上格子的建筑：grand camp / timber camp 只从升级来，
// 建造菜单不列它们。
var PlaceableBuildings = []string{
	"base-camp",
	"grand-camp",
	"lumber-camp",
	"timber-camp",
	"sawmill",
	"quarry",
	"stone-yard",
	"iron-mine",
	"clay-pit",
	"fishery",
	"warehouse",
	"market",
	"smokehouse",
	"brick-kiln",
	"workshop",
	"plantation",
	"residence",
	"stone-residence",
	"migrant-camp",
}

// PlaceableBuilding 是能上格子的建筑名（TS 字符串联合类型）。
type PlaceableBuilding = string

// PausableBuildings 是能暂停的生产建筑：伐木场 / timber camp / 采石场 /
// 渔场 / 种植园 / 锯木厂 / 熏鱼坊。
var PausableBuildings = []string{
	"lumber-camp",
	"timber-camp",
	"quarry",
	"stone-yard",
	"fishery",
	"plantation",
	"sawmill",
	"smokehouse",
	"brick-kiln",
	"workshop",
}

// IsPausable 报告这类生产建筑有没有暂停开关（阶段由调用方判）。
func IsPausable(building string) bool {
	for _, item := range PausableBuildings {
		if item == building {
			return true
		}
	}
	return false
}

// IsPlaceable 报告这座建筑能不能落：建造菜单按它决定点不点得动。
func IsPlaceable(building string) bool {
	for _, item := range PlaceableBuildings {
		if item == building {
			return true
		}
	}
	return false
}

// IsCampBuilding 报告是不是营地类：basecamp / grand camp / 建镇后的大帐同待遇，
// 按 kind 分流的判定都用它（v0.4.8 补 great-camp）。
func IsCampBuilding(building string) bool {
	return building == "base-camp" || building == "grand-camp" || building == "great-camp"
}

// IsLumberBuilding 报告是不是伐木类建筑：伐木场与它升级后的 timber camp
// 共用同一套规则。
func IsLumberBuilding(building string) bool {
	return building == "lumber-camp" || building == "timber-camp"
}

// IsQuarryBuilding 报告是不是采石类：采石场与升级后的石料场共用同一套规则。
func IsQuarryBuilding(building string) bool {
	return building == "quarry" || building == "stone-yard"
}

// IsResidenceBuilding 报告是不是住人类：住宅与升级后的石造住宅共用同一套规则。
func IsResidenceBuilding(building string) bool {
	return building == "residence" || building == "stone-residence"
}

// IsHomeBuilding 报告是不是带工具架的住处（营地族与住宅族）。
func IsHomeBuilding(building string) bool {
	return IsCampBuilding(building) || building == "migrant-camp" || IsResidenceBuilding(building)
}

// BuildingTech 是建造前要先买下的科技卡（TS BUILDING_TECH）。
var BuildingTech = map[string]string{
	"brick-kiln": "bricks",
	"workshop":   "tool-forge",
}

// IsBuildingLocked 报告这座建筑要的科技还没买（TS isBuildingLocked）。
func IsBuildingLocked(building string, owned []string) bool {
	tech, ok := BuildingTech[building]
	if !ok {
		return false
	}
	for _, id := range owned {
		if id == tech {
			return false
		}
	}
	return true
}

// SiteStage 是工地上的三态：地基 → 立骨架 → 建成。
type SiteStage = string

// SiteStages 是建造过程的先后顺序：地基 → 骨架 → 建成。
var SiteStages = []string{"foundation", "construction", "finished"}

// BuildFacing 是建筑朝向：六边形绕心转 60° 仍是同一块地，所以只有六档（0~5）。
type BuildFacing = int

// FacingYawStep 是一档朝向转多少：60°。
// （TS 常量 FACING_YAW 与函数 facingYaw 撞名，按合同 §6 常量改名。）
const FacingYawStep = math.Pi / 3

// BuildWorker 是工地上的一个工人：记到岗时刻，满员时用它定下动工时间。
type BuildWorker struct {
	ID int `json:"id"`
	// ArriveAt 是到岗时刻（游戏秒），按路网从营地走到工地算出来。
	ArriveAt float64 `json:"arriveAt"`
}

// BuildSite 是一座建筑：记格子、哪一座、动工时刻、上了岗的人；阶段全部派生。
type BuildSite struct {
	Building string    `json:"building"`
	Coord    TileCoord `json:"coord"`
	// Annexes 是附属格（v0.4.0 换代：annex 单格 → annexes 数组，大帐三格两附）：
	// 按模型本地格序——第一格对主格的 +X，第二格对 +X 顺时针 60°；没有就缺键。
	Annexes []TileCoord `json:"annexes,omitempty"`
	// StartedAt 是动工时的游戏总秒数；有岗位的建筑在岗满员前是 null。
	StartedAt *float64 `json:"startedAt"`
	// Workers 是上岗的村民：没有岗位要求的建筑是空数组。
	Workers []BuildWorker `json:"workers"`
	// Paused 是生产建筑暂停：不再采集 / 发车，工人退回闲人。
	Paused bool `json:"paused"`
}

// PlaceRequest 是一次落地请求：壳点地图时填给世界。
type PlaceRequest struct {
	Building string    `json:"building"`
	Coord    TileCoord `json:"coord"`
}

// BuildBlockReason 是不能落地的原因（顺序即提示优先级：名额先看，再看地，
// 再看地上有什么，再看占没占，再看够不够格，最后看走不走到）。
// `water` / `not-lake` = 陆上建筑落在水上 / 渔场不在湖上，`market-only` =
// 市场已有第二座不许盖，`adjacent` = 六邻里贴着别的建筑，`no-trees` /
// `no-stones` / `no-shore` / `no-lumber-camp` = 伐木场 / 采石场离料太远、
// 渔场四周没有岸、锯木场没贴着伐木场，`unreachable` = 从营地走不过去。
// 起手营地复用 `no-shore` / `no-trees` / `no-stones`：走得到的区域里缺水岸 / 林缘 / 石缘。
// 空串 ⇔ TS null（能落）。TS type BuildBlock 改名避函数撞名（合同 §6）。
type BuildBlockReason = string

// PlaceBlockReason 是落位判定的不能落地原因：在 BuildBlockReason 上加上
// 库存与田——地形 / 占用 / 可达都过了，还可能是钱不够、田格不能建、
// 种植园周围没有可种的邻格。空串 ⇔ TS null（能落）。
// TS type PlaceBlock 改名避函数撞名（合同 §6）。
type PlaceBlockReason = string

// UpgradeBlock 是升级卡在哪一项：'not-finished' / 'experience' / 'no-annex' /
// 资源名；空串 ⇔ TS null（可以升级）。
type UpgradeBlock = string

// BuildBlock 是这一格为什么落不下这一座；能落返回空串。
//
// 市场全场只许一座（在建的也算），名额用完整张地图都拦；树林 / 石滩的格子
// 有树有石头，不能盖；水面与地图外不能盖，只有渔场反过来落在湖上、六邻里得有
// 一格是岸；已经有建筑的一格不能再盖（含附属格），营地还只许一座，贴着别的
// 建筑也不能盖（建筑之间要隔一格，锯木场与伐木场这一对要贴着建是例外，田不算
// 建筑）；伐木场六邻里得有一格是树林、采石场得有一格是石头、锯木场得有一格是
// 伐木场（含在建）；营地建成之后，新的一座还得从营地走得到——水上的渔场从岸上
// 算——被水 / 林子 / 石滩围死的角落盖不了。仓库与居住营地跟营地一样只看地，
// 没有邻接要求。起手营地反过来验三条活路：水岸（渔场位）、林缘（伐木位）、
// 石缘（采石位）都得从落点走得到，缺哪样报哪样（TS v0.4.16）。
func BuildBlock(building string, coord TileCoord, tiles *TileMap, sites []BuildSite) BuildBlockReason {
	return BuildBlockAt(building, coord, tiles, sites, nil, 0)
}

// BuildBlockAt 是带路网与当前时刻的落位判定（TS buildBlock 的 roads/now 可选项）。
func BuildBlockAt(building string, coord TileCoord, tiles *TileMap, sites []BuildSite, roads []RoadLink, now float64) BuildBlockReason {
	// 名额用完：整张地图都拦，不用再看这一格
	if building == "market" {
		for _, site := range sites {
			if site.Building == "market" {
				return "market-only"
			}
		}
	}
	tile, ok := tiles.Get(coord)
	if !ok || !tile.Inside {
		return "outside"
	}
	parcel := tile.Parcel
	if parcel == 0 {
		parcel = 1
	}
	// 迁移者营地只建在新开的土地上，每片土地一座（含在建）
	if building == "migrant-camp" {
		if parcel == 1 {
			return "new-land-only"
		}
		for _, site := range sites {
			if site.Building != "migrant-camp" {
				continue
			}
			siteTile, _ := tiles.Get(site.Coord)
			siteParcel := siteTile.Parcel
			if siteParcel == 0 {
				siteParcel = 1
			}
			if siteParcel == parcel {
				return "one-per-parcel"
			}
		}
	}
	if IsWaterTerrain(tile.Terrain) {
		if building != "fishery" {
			return "water"
		}
	} else if building == "fishery" {
		return "not-lake"
	}
	if IsForestElement(tile.Element) {
		return "trees"
	}
	if IsStoneElement(tile.Element) {
		return "stones"
	}
	// 矿点上不能盖：黏土 / 铁矿石都算
	if IsDepositElement(tile.Element) {
		return "deposits"
	}
	if SiteCovers(sites, coord) {
		return "occupied"
	}
	if IsCampBuilding(building) {
		for _, site := range sites {
			if IsCampBuilding(site.Building) {
				return "occupied"
			}
		}
	}
	// 建筑之间要隔一格；锯木场与伐木场这一对要贴着建，互相不算「贴太近」；
	// 双格建筑的主格与附属格都算；田不算建筑，挨着田能落
	for _, site := range sites {
		if isSawmillLumberPair(building, site.Building) {
			continue
		}
		if HexDistance(coord, site.Coord) == 1 || site.HasAnnexAt(coord, 1) {
			return "adjacent"
		}
	}
	if building == "lumber-camp" && !elementAround(coord, tiles, IsForestElement) {
		return "no-trees"
	}
	if building == "quarry" && !elementAround(coord, tiles, IsStoneElement) {
		return "no-stones"
	}
	if building == "iron-mine" && !elementAround(coord, tiles, IsIronOreElement) {
		return "no-iron-ore"
	}
	if building == "clay-pit" && !elementAround(coord, tiles, IsClayElement) {
		return "no-clay"
	}
	// 采矿场 / 采土场要等这片土地的迁移者营建成（营地是新地的落脚点）
	if building == "iron-mine" || building == "clay-pit" {
		hasCamp := false
		for _, site := range sites {
			if site.Building != "migrant-camp" {
				continue
			}
			siteTile, _ := tiles.Get(site.Coord)
			siteParcel := siteTile.Parcel
			if siteParcel == 0 {
				siteParcel = 1
			}
			if siteParcel == parcel && StageAt(site, now) == "finished" {
				hasCamp = true
				break
			}
		}
		if !hasCamp {
			return "no-migrant-camp"
		}
	}
	if building == "fishery" && len(shoreTiles(coord, tiles)) == 0 {
		return "no-shore"
	}
	if building == "sawmill" {
		nearLumber := false
		for _, site := range sites {
			if IsLumberBuilding(site.Building) && HexDistance(coord, site.Coord) == 1 {
				nearLumber = true
				break
			}
		}
		if !nearLumber {
			return "no-lumber-camp"
		}
	}
	// 可达：普通建筑走得到营地就够；迁移者营地对路网验，路网还没铺就连最近的建筑
	if building == "migrant-camp" {
		goals := RoadTilesOf(roads)
		if len(goals) == 0 {
			for _, site := range sites {
				goals = append(goals, site.Coord)
			}
		}
		if len(ShortestWalk(coord, goals, tiles)) > 0 {
			return ""
		}
		return "no-road"
	}
	// 起手营地还没有营地可走：改验三条活路 —— 水岸（渔场位）、林缘（伐木位）、石缘（采石位）都得走得到（TS v0.4.16）
	if building == "base-camp" {
		return startResourceGap(coord, tiles)
	}
	if !reachableFromCamp(building, coord, tiles, sites) {
		return "unreachable"
	}
	return ""
}

// isSawmillLumberPair 报告锯木场是不是必须贴着伐木类建筑的一对：
// 这一对互相不算「贴太近」，双向豁免。
func isSawmillLumberPair(a, b string) bool {
	return (a == "sawmill" && IsLumberBuilding(b)) || (IsLumberBuilding(a) && b == "sawmill")
}

// BuildCostOf 是这一座的建造费用；免费建筑交回空数组（按 ResourceKinds 顺序）。
func BuildCostOf(building string) []ResourceCost {
	cost := BuildSpecs[building].Cost
	out := []ResourceCost{}
	for _, kind := range ResourceKinds {
		amount, ok := cost[kind]
		if !ok {
			continue
		}
		out = append(out, ResourceCost{Kind: kind, Amount: float64(amount)})
	}
	return out
}

// PlaceBlock 是落位判定：田格不能建先拦，再看地形 / 占用 / 相邻 / 可达，
// 最后看库存够不够付费用。post 是商队出现点立旗标的那格：同「占用」待遇，
// 不能再盖。能落返回空串。
func PlaceBlock(building string, coord TileCoord, tiles *TileMap, sites []BuildSite, stock ResourceStock, fields []TileCoord, post *TileCoord) PlaceBlockReason {
	return PlaceBlockAt(building, coord, tiles, sites, stock, fields, post, nil, 0)
}

// PlaceBlockAt 是带路网与当前时刻的落位判定（TS placeBlock 的 roads/now 可选项）。
func PlaceBlockAt(building string, coord TileCoord, tiles *TileMap, sites []BuildSite, stock ResourceStock, fields []TileCoord, post *TileCoord, roads []RoadLink, now float64) PlaceBlockReason {
	// grand camp / great camp / timber camp / 石料场 / 石造住宅只能从升级来，不走落位入口
	switch building {
	case "grand-camp", "great-camp", "timber-camp", "stone-yard", "stone-residence":
		return "upgrade-only"
	}
	// 田格不能建先拦：田都长在种植园六邻里，放后面会被 `adjacent` 盖掉
	for _, field := range fields {
		if SameCoord(&field, &coord) {
			return "field"
		}
	}
	// 商队出现点那格立着旗标：同「占用」待遇
	if post != nil && SameCoord(&coord, post) {
		return "occupied"
	}
	if reason := BuildBlockAt(building, coord, tiles, sites, roads, now); reason != "" {
		return reason
	}
	if building == "plantation" && !hasPlantableNeighbor(coord, tiles, sites, fields, post) {
		return "no-fields"
	}
	if CanAfford(stock, BuildCostOf(building)) {
		return ""
	}
	return "resources"
}

// hasPlantableNeighbor 是种植园的六邻里有没有能种田的空地：
// 田与商队出现点占的格都不算。
func hasPlantableNeighbor(coord TileCoord, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord) bool {
	for _, next := range Neighbors(coord.Col, coord.Row) {
		tile, _ := tiles.Get(next)
		if !IsWalkable(tile) {
			continue
		}
		if SiteCovers(sites, next) {
			continue
		}
		if SameCoord(&next, post) {
			continue
		}
		onField := false
		for _, field := range fields {
			if SameCoord(&field, &next) {
				onField = true
				break
			}
		}
		if onField {
			continue
		}
		return true
	}
	return false
}

// reachableFromCamp 是营地落成之后才有路可走：营地还没盖，这一条不拦。
// 水上的渔场看岸边通不通。
func reachableFromCamp(building string, coord TileCoord, tiles *TileMap, sites []BuildSite) bool {
	var camp *BuildSite
	for i := range sites {
		if IsCampBuilding(sites[i].Building) {
			camp = &sites[i]
			break
		}
	}
	if camp == nil {
		return true
	}
	if building != "fishery" {
		return HasPath(camp.Coord, coord, tiles)
	}
	for _, shore := range shoreTiles(coord, tiles) {
		if HasPath(camp.Coord, shore, tiles) {
			return true
		}
	}
	return false
}

// startResourceGap 是起手营地的三条活路（TS startResourceGap，v0.4.16）：
// 走得到的区域里，水岸（渔场位）、林缘（伐木位）、石缘（采石位）缺哪样。
// 报缺顺序 水 → 树 → 石，提示复用渔场 / 伐木场 / 采石场那三条；齐了返回空串。
func startResourceGap(coord TileCoord, tiles *TileMap) BuildBlockReason {
	shore, trees, stones := false, false, false
	for _, spot := range WalkableRegion(coord, tiles) {
		for _, next := range Neighbors(spot.Col, spot.Row) {
			tile, ok := tiles.Get(next)
			if !ok {
				continue
			}
			if IsWaterTerrain(tile.Terrain) {
				shore = true
			}
			if IsForestElement(tile.Element) {
				trees = true
			}
			if IsStoneElement(tile.Element) {
				stones = true
			}
		}
		if shore && trees && stones {
			return ""
		}
	}
	if !shore {
		return "no-shore"
	}
	if !trees {
		return "no-trees"
	}
	return "no-stones"
}

// shoreTiles 是岸边：水格六邻里的陆地格；岸上走不走得到由可达性另判。
func shoreTiles(coord TileCoord, tiles *TileMap) []TileCoord {
	var out []TileCoord
	for _, next := range Neighbors(coord.Col, coord.Row) {
		tile, ok := tiles.Get(next)
		if ok && tile.Inside && !IsWaterTerrain(tile.Terrain) {
			out = append(out, next)
		}
	}
	return out
}

// elementAround 是六邻里有没有这一种元素：伐木场要挨着树，采石场要挨着石头。
func elementAround(coord TileCoord, tiles *TileMap, matches func(GroundElement) bool) bool {
	for _, next := range Neighbors(coord.Col, coord.Row) {
		tile, _ := tiles.Get(next)
		if matches(tile.Element) {
			return true
		}
	}
	return false
}

// JobSlotsOf 是这一座要几个工人才能动工；没登记的建筑不需要人。
func JobSlotsOf(building string) int {
	return BuildSpecs[building].Jobs
}

// HousingOf 是这一座建成后住几个人；不住人的是 0。
func HousingOf(building string) int {
	return BuildSpecs[building].Housing
}

// StageGameSecondsOf 是这一座造一段要多少游戏秒。
func StageGameSecondsOf(building string) float64 {
	return float64(BuildSpecs[building].StageGameSeconds)
}

// TotalGameSecondsOf 是这一座从动工到建成要多少游戏秒：两段。
func TotalGameSecondsOf(building string) float64 {
	return StageGameSecondsOf(building) * BuildStageCount
}

// StorageCapacityOf 是这一座建成后的仓储上限（四种资源合计）；
// 不能收货的返回 false（TS `storage ?? null`，数值表里 0 ⇔ 缺席 ⇔ null）。
func StorageCapacityOf(building string) (float64, bool) {
	storage := BuildSpecs[building].Storage
	if storage == 0 {
		return 0, false
	}
	return float64(storage), true
}

// CoverageRadiusOf 是这一座的服务半径（格）；没有覆盖范围的返回 false
// （TS `coverage ?? null`，数值表里 0 ⇔ 缺席 ⇔ null）。
func CoverageRadiusOf(building string) (int, bool) {
	coverage := BuildSpecs[building].Coverage
	if coverage == 0 {
		return 0, false
	}
	return coverage, true
}

// SiteCovers 是这一格被哪座建筑占着：主格或附属格。
// 落位、种田、站人凡是要找空地的都问它。
func SiteCovers(sites []BuildSite, coord TileCoord) bool {
	for i := range sites {
		site := &sites[i]
		if SameCoord(&site.Coord, &coord) {
			return true
		}
		if site.HasAnnex(coord) {
			return true
		}
	}
	return false
}

// CampUpgradeCostOf 是营地升级的费用清单（顺序即检查顺序）。
// ⚠ TS `campUpgradeCost` 按合同 §1 应作 CampUpgradeCost，但与 balance.go 的
// 数值表 CampUpgradeCost 撞名（合同 §4/§5 自相矛盾）；balance.go 已定稿，
// 故本函数加 Of 后缀，见交付报告。
func CampUpgradeCostOf() []ResourceCost {
	out := []ResourceCost{}
	for _, kind := range ResourceKinds {
		amount, ok := CampUpgradeCost[kind]
		if !ok {
			continue
		}
		out = append(out, ResourceCost{Kind: kind, Amount: float64(amount)})
	}
	return out
}

// freeNeighbors 是六个邻居里能当附属格的空格：地图内、非水面、没有建筑与
// 工地、没有田、也不是商队旗标格（跟普通落位同规则，只免「建筑隔一格」）。
func freeNeighbors(main TileCoord, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord) []TileCoord {
	var out []TileCoord
	for _, next := range Neighbors(main.Col, main.Row) {
		tile, ok := tiles.Get(next)
		if !ok || !tile.Inside || IsWaterTerrain(tile.Terrain) {
			continue
		}
		onField := false
		for _, field := range fields {
			if SameCoord(&field, &next) {
				onField = true
				break
			}
		}
		if onField {
			continue
		}
		if post != nil && SameCoord(post, &next) {
			continue
		}
		if SiteCovers(sites, next) {
			continue
		}
		out = append(out, next)
	}
	return out
}

// AnnexCandidates 是营地升级的附属格：空格里还要没有树石
// （营地的院子不占林子）。
func AnnexCandidates(main TileCoord, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord) []TileCoord {
	var out []TileCoord
	for _, next := range freeNeighbors(main, tiles, sites, fields, post) {
		tile, _ := tiles.Get(next)
		if !IsForestElement(tile.Element) && !IsStoneElement(tile.Element) {
			out = append(out, next)
		}
	}
	return out
}

// LumberAnnexCandidates 是伐木场升级的附属格：空格就行，林子 / 石头格也可以
// ——伐木场多半被林子围着，只认空地会经常升不了；选中的格子在升级时把树石清掉。
func LumberAnnexCandidates(main TileCoord, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord) []TileCoord {
	return freeNeighbors(main, tiles, sites, fields, post)
}

// CampUpgradeBlock 是营地升级的条件：营地已建成、经验到 AGE I 的上限、
// 费用付得起、边上有一个空位做附属格；空串 = 可以升级。
func CampUpgradeBlock(tiles *TileMap, sites []BuildSite, fields []TileCoord, stock ResourceStock, experience, now float64, post *TileCoord) UpgradeBlock {
	var camp *BuildSite
	for i := range sites {
		if sites[i].Building == "base-camp" {
			camp = &sites[i]
			break
		}
	}
	if camp == nil {
		return "no-annex"
	}
	if StageAt(*camp, now) != "finished" {
		return "not-finished"
	}
	if experience < ExperienceCapOf(1, 0) {
		return "experience"
	}
	for _, cost := range CampUpgradeCostOf() {
		if stock.At(cost.Kind) < cost.Amount {
			return cost.Kind
		}
	}
	if len(AnnexCandidates(camp.Coord, tiles, sites, fields, post)) > 0 {
		return ""
	}
	return "no-annex"
}

// LumberUpgradeBlock 是伐木场升级的条件：建成了、边上有一个空格做附属格
// （科技由调用方先判）；空串 = 可以升级。
func LumberUpgradeBlock(site BuildSite, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord, now float64) UpgradeBlock {
	if StageAt(site, now) != "finished" {
		return "not-finished"
	}
	if len(LumberAnnexCandidates(site.Coord, tiles, sites, fields, post)) > 0 {
		return ""
	}
	return "no-annex"
}

// ResidenceUpgradeCostOf 是住宅升级的费用清单（顺序即检查顺序）。
func ResidenceUpgradeCostOf() []ResourceCost {
	out := []ResourceCost{}
	for _, kind := range ResourceKinds {
		amount, ok := ResidenceUpgradeCost[kind]
		if !ok {
			continue
		}
		out = append(out, ResourceCost{Kind: kind, Amount: float64(amount)})
	}
	return out
}

// QuarryAnnexCandidates 是采石场升级的附属格：石头地形上、石头已经采完的空格。
func QuarryAnnexCandidates(main TileCoord, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord) []TileCoord {
	out := []TileCoord{}
	for _, next := range freeNeighbors(main, tiles, sites, fields, post) {
		tile, _ := tiles.Get(next)
		if IsStoneTerrain(tile.Terrain) && !IsStoneElement(tile.Element) {
			out = append(out, next)
		}
	}
	return out
}

// QuarryUpgradeBlock 是采石场升级的条件：建成了、边上有一格采完石头的空格。
func QuarryUpgradeBlock(site BuildSite, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord, now float64) UpgradeBlock {
	if StageAt(site, now) != "finished" {
		return "not-finished"
	}
	if len(QuarryAnnexCandidates(site.Coord, tiles, sites, fields, post)) > 0 {
		return ""
	}
	return "no-annex"
}

// ResidenceUpgradeBlock 是住宅升级的条件：建成了、费用付得起、边上有一个空位。
func ResidenceUpgradeBlock(site BuildSite, tiles *TileMap, sites []BuildSite, fields []TileCoord, stock ResourceStock, post *TileCoord, now float64) UpgradeBlock {
	if StageAt(site, now) != "finished" {
		return "not-finished"
	}
	for _, cost := range ResidenceUpgradeCostOf() {
		if stock.At(cost.Kind) < cost.Amount {
			return cost.Kind
		}
	}
	if len(AnnexCandidates(site.Coord, tiles, sites, fields, post)) > 0 {
		return ""
	}
	return "no-annex"
}

// AnnexYawAt 是主格 → 附属格的方位角：双格建筑把模型的 +X 对准隔壁格心。
func AnnexYawAt(main, annex TileCoord) float64 {
	from := TileCenter(main.Col, main.Row)
	to := TileCenter(annex.Col, annex.Row)
	return math.Atan2(-(to.Z - from.Z), to.X-from.X)
}

// StageAt 是这一刻这一座画到哪一步了。
func StageAt(site BuildSite, now float64) SiteStage {
	if site.StartedAt == nil {
		return "foundation"
	}
	elapsed := now - *site.StartedAt
	if elapsed < StageGameSecondsOf(site.Building) {
		return "foundation"
	}
	if elapsed < TotalGameSecondsOf(site.Building) {
		return "construction"
	}
	return "finished"
}

// ProgressAt 是这一刻建到几成：0~1，时钟回跳按 0 算，建成后钉在 1；
// 还没动工是 0。
func ProgressAt(site BuildSite, now float64) float64 {
	if site.StartedAt == nil {
		return 0
	}
	elapsed := now - *site.StartedAt
	if !(elapsed > 0) {
		return 0
	}
	return math.Min(elapsed/TotalGameSecondsOf(site.Building), 1)
}

// FacingAt 是这一格上的这一座朝哪边（0~5）：只由「格子 + 建筑」决定，与时间无关。
// 虚影与落成后的建筑读同一个函数，所以落位前后朝向一致。
func FacingAt(coord TileCoord, building string) BuildFacing {
	unit := HashUnit(MixSeed(u32(int64(coord.Col)), u32(int64(coord.Row))), Fnv1a(building))
	return int(math.Floor(unit*6)) % 6
}

// FacingYaw 是朝向（0~5）→ 绕 y 轴的弧度。
func FacingYaw(facing BuildFacing) float64 {
	return float64(facing) * FacingYawStep
}

// —— 建造菜单（v0.4.0，TS core/construction 的 BUILD_MENU 系）——

// BuildMenuItem 是建造菜单里能点的建筑（TS BuildMenuItem：营地系与 timber camp 不进菜单）。
type BuildMenuItem = PlaceableBuilding

// BuildMenuTab 是建造菜单的分页：业务页 AGE II 起才有（BuildDock 与请愿的池子共用这一份表）。
type BuildMenuTab = string

// BuildMenu 是建造菜单（TS BUILD_MENU）。
var BuildMenu = map[BuildMenuTab][]BuildMenuItem{
	"gathering":  {"lumber-camp", "quarry", "iron-mine", "clay-pit"},
	"food":       {"fishery", "plantation"},
	"production": {"sawmill", "smokehouse", "brick-kiln", "workshop"},
	"home":       {"warehouse", "residence", "market", "migrant-camp"},
}

// Age2Buildings / Age3Buildings 是 AGE II / III 才解锁的菜单建筑。
var Age2Buildings = []string{"sawmill", "market", "smokehouse"}
var Age3Buildings = []string{"migrant-camp", "iron-mine", "clay-pit"}

// IsAge2Building 报告这座建筑是不是 AGE II 才进菜单。
func IsAge2Building(building string) bool { return containsString(Age2Buildings, building) }

// IsAge3Building 报告这座建筑是不是 AGE III 才进菜单。
func IsAge3Building(building string) bool { return containsString(Age3Buildings, building) }

// BuildMenuTabOf 是一页里当前能落的建筑：AGE 门与科技门都过才列。
func BuildMenuTabOf(tab BuildMenuTab, age int, owned ...[]string) []BuildMenuItem {
	techOwned := []string{}
	if len(owned) > 0 {
		techOwned = owned[0]
	}
	out := []BuildMenuItem{}
	for _, building := range BuildMenu[tab] {
		if age < 2 && IsAge2Building(building) {
			continue
		}
		if age < 3 && IsAge3Building(building) {
			continue
		}
		if IsBuildingLocked(building, techOwned) {
			continue
		}
		out = append(out, building)
	}
	return out
}

// BuildMenuOf 当前纪元能落的建筑清单（TS buildMenuOf；owned 可选）。
func BuildMenuOf(age int, owned ...[]string) []BuildMenuItem {
	tabs := []BuildMenuTab{"gathering", "food", "production", "home"}
	menu := []BuildMenuItem{}
	for _, tab := range tabs {
		menu = append(menu, BuildMenuTabOf(tab, age, owned...)...)
	}
	return menu
}

// —— 大营建镇（v0.4.0，TS core/construction 的 greatCamp 系）——

// GreatCampUpgradeCostOf 是大营建镇的费用清单（顺序即检查顺序）。
func GreatCampUpgradeCostOf() []ResourceCost {
	costs := []ResourceCost{}
	for _, kind := range ResourceKinds {
		if amount, ok := GreatCampUpgradeCost[kind]; ok {
			costs = append(costs, ResourceCost{Kind: kind, Amount: float64(amount)})
		}
	}
	return costs
}

// isFlatFree 一格能不能做第三格：地图内、非水面、无树石、无田、无旗标、没建筑（TS isFlatFree）。
func isFlatFree(coord TileCoord, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord) bool {
	tile, ok := tiles.Get(coord)
	if !ok || !tile.Inside || IsWaterTerrain(tile.Terrain) {
		return false
	}
	if IsForestElement(tile.Element) || IsStoneElement(tile.Element) {
		return false
	}
	for _, field := range fields {
		if SameCoord(&field, &coord) {
			return false
		}
	}
	if post != nil && SameCoord(post, &coord) {
		return false
	}
	return !SiteCovers(sites, coord)
}

// GreatCampAnnexCandidates 大营建镇的三格团：保住已有的第一附格，只摇第三格落在
// 它顺时针还是逆时针。交回按模型本地格序排好的附格表（[+X 格, +X 顺时针 60° 格]）。
func GreatCampAnnexCandidates(main, existing TileCoord, tiles *TileMap, sites []BuildSite, fields []TileCoord, post *TileCoord) [][]TileCoord {
	ring := Neighbors(main.Col, main.Row)
	at := -1
	for index, next := range ring {
		if SameCoord(&next, &existing) {
			at = index
			break
		}
	}
	if at < 0 {
		return nil
	}
	candidates := [][]TileCoord{}
	// 已有附格当 +X 格：第三格接在顺时针下一格
	clockwise := ring[(at+1)%6]
	if isFlatFree(clockwise, tiles, sites, fields, post) {
		candidates = append(candidates, []TileCoord{existing, clockwise})
	}
	// 已有附格当顺时针 60° 那一格：第三格是逆时针上一格，排在第一格
	counter := ring[(at+5)%6]
	if isFlatFree(counter, tiles, sites, fields, post) {
		candidates = append(candidates, []TileCoord{counter, existing})
	}
	return candidates
}

// GreatCampUpgradeBlock 大营建镇卡在哪一项：大营建完 / 经验满 100 / 资源够 /
// 紧贴第三格有空位；空串 = 可以建镇（TS greatCampUpgradeBlock）。
func GreatCampUpgradeBlock(tiles *TileMap, sites []BuildSite, fields []TileCoord, stock ResourceStock, experience, now float64, post *TileCoord) UpgradeBlock {
	var camp *BuildSite
	for i := range sites {
		if sites[i].Building == "grand-camp" {
			camp = &sites[i]
			break
		}
	}
	if camp == nil {
		return "no-annex"
	}
	if StageAt(*camp, now) != "finished" {
		return "not-finished"
	}
	if experience < ExperienceMax {
		return "experience"
	}
	for _, cost := range GreatCampUpgradeCostOf() {
		if stock.At(cost.Kind) < cost.Amount {
			return cost.Kind
		}
	}
	existing := (*TileCoord)(nil)
	if camp.FirstAnnex() != nil {
		existing = camp.FirstAnnex()
	}
	if existing == nil {
		return "no-annex"
	}
	if len(GreatCampAnnexCandidates(camp.Coord, *existing, tiles, sites, fields, post)) > 0 {
		return ""
	}
	return "no-annex"
}

// —— 建筑编号（v0.4.0，TS core/construction 的 serial 系）——

// AnnexesSlice 交回附属格表（没有交 nil）：整体带走用（TS site.annexes 原样）。
func (s BuildSite) AnnexesSlice() []TileCoord { return s.Annexes }

// FirstAnnex 是第一附属格：没有交 nil（双格建筑的常用读法，TS `site.annexes?.[0]`）。
func (s BuildSite) FirstAnnex() *TileCoord {
	if len(s.Annexes) == 0 {
		return nil
	}
	return &s.Annexes[0]
}

// HasAnnex 是全部附属格里有没有这一格（TS `site.annexes?.some(sameCoord)`）：
// 大帐三格两附，两个附属格都要认——只查 FirstAnnex 会漏第二附。
func (s BuildSite) HasAnnex(coord TileCoord) bool {
	for i := range s.Annexes {
		if SameCoord(&s.Annexes[i], &coord) {
			return true
		}
	}
	return false
}

// HasAnnexAt 是全部附属格里有没有与 coord 距离恰为 dist 的（TS
// `site.annexes?.some(annex => hexDistance(coord, annex) === dist)`）。
func (s BuildSite) HasAnnexAt(coord TileCoord, dist int) bool {
	for i := range s.Annexes {
		if HexDistance(coord, s.Annexes[i]) == dist {
			return true
		}
	}
	return false
}

// IsUniqueBuilding 全场只有一座的建筑：名字后面不带编号。
func IsUniqueBuilding(building string) bool {
	return building == "base-camp" || building == "grand-camp" ||
		building == "great-camp" || building == "market"
}

// UpgradeFamilyOf 升级不换号：升级来的建筑与原建筑归一族（伐木 / 采石 / 住人三系）。
func UpgradeFamilyOf(building string) string {
	switch {
	case IsLumberBuilding(building):
		return "lumber-camp"
	case IsQuarryBuilding(building):
		return "quarry"
	case IsResidenceBuilding(building):
		return "residence"
	}
	return building
}

// SerialFamily 是旧名兼容：交回升级族（TS serialFamily 已更名 upgradeFamilyOf）。
func SerialFamily(building string) string { return UpgradeFamilyOf(building) }

// BuildingSerialOf 建筑编号（1 起）：同系按落位顺序编，落位即定、升级不改
// ——伐木场 #2 升成 timber camp 仍是 #2。唯一建筑与不在工地表里的格子交回 0（TS null）。
func BuildingSerialOf(sites []BuildSite, coord TileCoord) (int, bool) {
	at := -1
	for i := range sites {
		if SameCoord(&sites[i].Coord, &coord) || sites[i].HasAnnex(coord) {
			at = i
			break
		}
	}
	if at < 0 {
		return 0, false
	}
	building := sites[at].Building
	if IsUniqueBuilding(building) {
		return 0, false
	}
	family := UpgradeFamilyOf(building)
	serial := 1
	for i := 0; i < at; i++ {
		if UpgradeFamilyOf(sites[i].Building) == family {
			serial++
		}
	}
	return serial, true
}

// BuildingCountsOf 建筑按种类计数：同一种计一座，顺序按落位先后。
func BuildingCountsOf(sites []BuildSite) []BuildingCount {
	counts := map[string]int{}
	out := []BuildingCount{}
	for _, site := range sites {
		if _, seen := counts[site.Building]; !seen {
			out = append(out, BuildingCount{Building: site.Building})
		}
		counts[site.Building]++
	}
	for i := range out {
		out[i].Count = counts[out[i].Building]
	}
	return out
}

// BuildingCount 是一种建筑的座数（TS buildingCountsOf 的条目）。
type BuildingCount struct {
	Building string `json:"building"`
	Count    int    `json:"count"`
}
