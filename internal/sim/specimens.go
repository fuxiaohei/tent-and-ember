package sim

import "fmt"

// 地面元素样张（TS core/hex/specimens 1:1）：素材页要摆的四种「一格」样本 —— 两种树林、两种石头。
//
// 样张不是手摆的：把真实生成器（BuildCovers / BuildTrees / BuildRocks）跑在
// 一张 5 × 5、全填同一种地形的小图上，只取中心那一格 —— 素材页看到的就是游戏里
// 会长出来的样子：树的数量区间、树冠深 / 浅、石头堆法全部一致。
//
// 树按片生长（草地 / 草甸要邻居才起头），单格图长不出疏林，所以样张必须有一圈邻居；
// 疏林 / 密林用哪一个种子由 findCoverSeed 找出来，同一份代码跑出来永远是同一张样张。
//
// 建筑样张不是生成的：它们是手作模型，这里只登记叫什么、落在哪种地形上、展示哪几档工地阶段。
// 造型在 game/models/buildings/。
//
// 只产出数据，不依赖 three / DOM。

// 样张小图的边长与中心格：中心格要有一圈同地形邻居，草地 / 草甸的疏林才长得起来。
const sampleSize = 5

const sampleCenter = sampleSize / 2

// seedLimit 是找种子时的上限；真到这一步说明生成规则被改坏了，别无限试。
const seedLimit = 512

// rockShowcaseCount 是石头样本取区间上沿（岩床 4 块 / 砾石边 2 块）：素材页要让人一眼看清「多石」有多多。
var rockShowcaseCount = map[Terrain]int{
	TerrainRocky:  4,
	TerrainGravel: 2,
}

// GroundSpecimenId 是素材页的地面样张 id：四种真·地面元素。
type GroundSpecimenId = GroundElement

// GroundSpecimen 是一张地面元素样张：落在它自己的地形上，树的坐标以格心为原点。
type GroundSpecimen struct {
	Kind    string           `json:"kind"`
	ID      GroundSpecimenId `json:"id"`
	Terrain Terrain          `json:"terrain"`
	// Trees 是这一格的树（已经平移到格心）；石头样本为空。
	Trees []TreePlacement `json:"trees"`
	// Rocks 是这一格的石头（已经平移到格心）；树林样本为空。
	Rocks []RockPlacement `json:"rocks"`
}

// BuildingId 是建筑：每加一座新建筑就往这个词表里加。
type BuildingId = string

// BuildingSpecimen 是一张建筑样张：手作模型，只登记名字、脚下地形与展示哪几档。
type BuildingSpecimen struct {
	Kind    string  `json:"kind"`
	ID      string  `json:"id"`
	Terrain Terrain `json:"terrain"`
	// Stages 是展示哪几档工地阶段：没给就是三档全出（大营两格一体起，没有地基那档）。
	Stages []SiteStage `json:"stages,omitempty"`
	// Smoke 是有烟的建筑：素材页给烟的播 / 停开关。
	Smoke bool `json:"smoke,omitempty"`
}

// CropStages 是一茬田的生长阶段：播种 → 成长 → 结果 → 收获完。
// 素材页拿它当田地样张的第四档开关（与建筑的 SiteStage 各管各的）。
var CropStages = []string{"sown", "growing", "ripe", "harvested"}

// CropStage 是 CropStages 词表里的一个。
type CropStage = string

// DefaultCropStage 是缺省看哪一茬：结果态最能看出种的是什么。
const DefaultCropStage CropStage = "ripe"

// CropId 是田里种的是什么：莓果与玉米。
type CropId = string

// FieldId 是田地：每加一种作物就往这个词表里加。
type FieldId = string

// FieldSpecimen 是一张田地样张：手作模型，登记种什么、脚下是哪种地形。
type FieldSpecimen struct {
	Kind    string `json:"kind"`
	ID      string `json:"id"`
	Crop    string `json:"crop"`
	Terrain string `json:"terrain"`
}

// VillagerId 是村民：一格样张站一小群；走路的动作各一张；推车只站一个人。
type VillagerId = string

// VillagerSpecimen 是一张村民样张：一格里站一小群人，每人按自己的种子抽一套行头，一起做同一个动作。
type VillagerSpecimen struct {
	Kind    string  `json:"kind"`
	ID      string  `json:"id"`
	Terrain Terrain `json:"terrain"`
	// Action 是这群人一起做哪个动作（姿态表在 render/villagerMount）。
	Action VillagerAction `json:"action"`
	// Seeds 是每个人的行头种子：同一种子永远同一套。
	Seeds []uint32 `json:"seeds"`
}

// CaravanId 是商队样张：人牵驮驴的休息 / 走动各一张，再加过夜的驻扎一张。
type CaravanId = string

// CaravanSpecimen 是一张商队样张。
type CaravanSpecimen struct {
	Kind    string  `json:"kind"`
	ID      string  `json:"id"`
	Terrain Terrain `json:"terrain"`
	// Setup 是这一格怎么布置：休息 / 走动是人驴在路上，驻扎是帐篷 + 火堆 + 趴着的驴。
	Setup string `json:"setup"`
}

// AssetSpecimen 是素材页能展示的任何一件：地面元素、建筑、田地、村民与商队。
type AssetSpecimen interface {
	assetSpecimen()
}

func (GroundSpecimen) assetSpecimen()   {}
func (BuildingSpecimen) assetSpecimen() {}
func (FieldSpecimen) assetSpecimen()    {}
func (VillagerSpecimen) assetSpecimen() {}
func (CaravanSpecimen) assetSpecimen()  {}

// AssetId 是素材的身份：侧栏按钮、页头说明都按它认。
type AssetId = string

// AssetGroupId 是素材分组的 id。
type AssetGroupId = string

// AssetGroup 是素材分组：左侧栏按类摆放。
type AssetGroup struct {
	ID        string          `json:"id"`
	Specimens []AssetSpecimen `json:"specimens"`
}

// groundSheetEntry 是地面样张表一行。
type groundSheetEntry struct {
	element GroundElement
	terrain Terrain
	cover   TreeCover // 空 = 石头样张
}

// groundSheet 是样张表：顺序就是素材页侧栏从上到下的顺序。
var groundSheet = []groundSheetEntry{
	{element: GroundDenseForest, terrain: TerrainForest, cover: TreeDense},
	{element: GroundSparseForest, terrain: TerrainGrass, cover: TreeSparse},
	{element: GroundManyStones, terrain: TerrainRocky},
	{element: GroundFewStones, terrain: TerrainGravel},
}

// sampleTerrain 是一张 5 × 5、全填同一种地形的小地图：给生成器一个能长片的真邻居。
// 样张小图的 TerrainMap 直接以包内字段构造（同包可见 unexported 字段）。
func sampleTerrain(terrain Terrain) *TerrainMap {
	frame := TileFrame{Cols: sampleSize, Rows: sampleSize}
	tiles := make([]TerrainTile, 0, sampleSize*sampleSize)
	land := newOrdSet()
	terr := newOrdMap[Terrain]()
	for row := 0; row < sampleSize; row++ {
		for col := 0; col < sampleSize; col++ {
			tiles = append(tiles, TerrainTile{TileCoord: TileCoord{Col: col, Row: row}, Terrain: terrain})
			key := LocalKey(frame, col, row)
			land.add(key)
			terr.set(key, terrain)
		}
	}
	return &TerrainMap{Tiles: tiles, land: land, frame: frame, terr: terr}
}

// findCoverSeed 是试种子直到中心格抽中想要的覆盖类型。
// 本包 covers 是帧内局部键，查中心格用 LocalKey(frame, SAMPLE_CENTER, SAMPLE_CENTER)。
func findCoverSeed(terrain *TerrainMap, cover TreeCover) (uint32, *ordMap[TreeCover]) {
	for seed := 1; seed <= seedLimit; seed++ {
		covers := BuildCovers(terrain, uint32(seed))
		if got, ok := covers.get(LocalKey(terrain.frame, sampleCenter, sampleCenter)); ok && got == cover {
			return uint32(seed), covers
		}
	}
	panic(fmt.Sprintf("specimen: no seed puts %s at the sample center", cover))
}

// findRockSeed 是试种子直到中心格的石头数正好是区间上沿（石头不看邻居，只看这一格的随机流）。
func findRockSeed(terrain *TerrainMap, count int) uint32 {
	for seed := 1; seed <= seedLimit; seed++ {
		rocks := BuildRocks(terrain, uint32(seed))
		own := 0
		for _, rock := range rocks {
			if rock.Col == sampleCenter && rock.Row == sampleCenter {
				own++
			}
		}
		if own == count {
			return uint32(seed)
		}
	}
	panic(fmt.Sprintf("specimen: no seed puts %d rocks at the sample center", count))
}

// centerTrees / centerRocks 是 TS 泛型 centerItems 的两份转写（Go 泛型取不到字段）：
// 只留中心格的那几件，并把坐标平移到格心（0, 0）—— 样张一格一个位置。
func centerTrees(items []TreePlacement) []TreePlacement {
	center := TileCenter(sampleCenter, sampleCenter)
	out := []TreePlacement{}
	for _, item := range items {
		if item.Col != sampleCenter || item.Row != sampleCenter {
			continue
		}
		item.X -= center.X
		item.Z -= center.Z
		out = append(out, item)
	}
	return out
}

func centerRocks(items []RockPlacement) []RockPlacement {
	center := TileCenter(sampleCenter, sampleCenter)
	out := []RockPlacement{}
	for _, item := range items {
		if item.Col != sampleCenter || item.Row != sampleCenter {
			continue
		}
		item.X -= center.X
		item.Z -= center.Z
		out = append(out, item)
	}
	return out
}

// assetSpecimensOf 是 TS 数组协变的适配：[]GroundSpecimen 等塞进 []AssetSpecimen。
func assetSpecimensOf[T AssetSpecimen](items []T) []AssetSpecimen {
	out := make([]AssetSpecimen, len(items))
	for i, item := range items {
		out[i] = item
	}
	return out
}

// BuildAssetGroups 是素材分组：左侧栏按类摆放 —— 资源（生成出来的地面元素）与建筑（手作模型）。
// 分组只描述「谁归哪一类」，文案留在 strings，两边用同一个 id 对齐。
func BuildAssetGroups() []AssetGroup {
	return []AssetGroup{
		{ID: "resources", Specimens: assetSpecimensOf(BuildGroundSpecimens())},
		{ID: "buildings", Specimens: assetSpecimensOf(BuildBuildingSpecimens())},
		{ID: "fields", Specimens: assetSpecimensOf(BuildFieldSpecimens())},
		{ID: "villagers", Specimens: BuildVillagerSpecimens()},
	}
}

// buildingSheetEntry 是建筑样张表一行。
type buildingSheetEntry struct {
	id      BuildingId
	terrain Terrain
	stages  []SiteStage
	smoke   bool
}

// buildingSheet 是建筑样张表：造型在 models/buildings/*Model 里，这里只登记叫什么、落在哪种地形上。
// 覆盖所有 BuildingId（漏一个语义就对不上），顺序就是素材页侧栏「Buildings」从上到下的顺序。
// TS 的 Object.keys(BUILDING_SHEET) 是插入序 → 用有序切片，禁用 Go map！
var buildingSheet = []buildingSheetEntry{
	{id: "base-camp", terrain: TerrainGrass},
	{id: "grand-camp", terrain: TerrainGrass, stages: []SiteStage{"construction", "finished"}},
	{id: "lumber-camp", terrain: TerrainMeadow},
	// 伐木场的两格升级：主格沿用伐木场、隔壁那格是补种的院子
	{id: "timber-camp", terrain: TerrainMeadow, stages: []SiteStage{"construction", "finished"}},
	{id: "sawmill", terrain: TerrainMeadow},
	{id: "warehouse", terrain: TerrainMeadow},
	{id: "market", terrain: TerrainGrass},
	// 商队出现点只有建成态：一杆旗立在那儿，没有工地阶段
	{id: "caravan-post", terrain: TerrainGrass, stages: []SiteStage{"finished"}},
	{id: "quarry", terrain: TerrainGravel},
	{id: "fishery", terrain: TerrainLake},
	{id: "smokehouse", terrain: TerrainGrass, smoke: true},
	{id: "plantation", terrain: TerrainMeadow},
	{id: "residence", terrain: TerrainGrass},
}

// BuildBuildingSpecimens 是建筑样张：键序就是侧栏「Buildings」从上到下的顺序。
func BuildBuildingSpecimens() []BuildingSpecimen {
	out := make([]BuildingSpecimen, 0, len(buildingSheet))
	for _, entry := range buildingSheet {
		out = append(out, BuildingSpecimen{
			Kind:    "building",
			ID:      entry.id,
			Terrain: entry.terrain,
			Stages:  entry.stages,
			Smoke:   entry.smoke,
		})
	}
	return out
}

// BuildFieldSpecimens 是田地样张：造型在 models/fields/，这里只登记种什么、落在哪种地形上。
// 顺序就是素材页侧栏「Fields」里从上到下的顺序。
func BuildFieldSpecimens() []FieldSpecimen {
	return []FieldSpecimen{
		{Kind: "field", ID: "berry-field", Crop: "berry", Terrain: "meadow"},
		{Kind: "field", ID: "corn-field", Crop: "corn", Terrain: "meadow"},
	}
}

// villagerSeeds 是一群村民的六个种子：行头互不重样，动作样张沿用同一批人。
var villagerSeeds = []uint32{1, 30, 79, 49, 4, 12}

// BuildVillagerSpecimens 是村民样张：一格里站六个人，每人的行头由自己的种子随机抽。
// 待机之后每个动作一张，地形跟着活儿走：伐木在草甸、采石在砾石边、钓鱼在湖面、建造在草地。
func BuildVillagerSpecimens() []AssetSpecimen {
	return []AssetSpecimen{
		VillagerSpecimen{Kind: "villager", ID: "villagers", Terrain: TerrainGrass, Action: "idle", Seeds: villagerSeeds},
		VillagerSpecimen{Kind: "villager", ID: "villagers-walk", Terrain: TerrainGrass, Action: "walk", Seeds: villagerSeeds},
		// 推车只摆一个人：车占掉半格，多几个人就挤成一团
		VillagerSpecimen{Kind: "villager", ID: "villagers-cart", Terrain: TerrainGrass, Action: "cart", Seeds: []uint32{21}},
		VillagerSpecimen{Kind: "villager", ID: "villagers-chop", Terrain: TerrainMeadow, Action: "chop", Seeds: villagerSeeds},
		VillagerSpecimen{Kind: "villager", ID: "villagers-quarry", Terrain: TerrainGravel, Action: "quarry", Seeds: villagerSeeds},
		VillagerSpecimen{Kind: "villager", ID: "villagers-fish", Terrain: TerrainGravel, Action: "fish", Seeds: villagerSeeds},
		VillagerSpecimen{Kind: "villager", ID: "villagers-harvest", Terrain: TerrainMeadow, Action: "harvest", Seeds: villagerSeeds},
		VillagerSpecimen{Kind: "villager", ID: "villagers-build", Terrain: TerrainGrass, Action: "build", Seeds: villagerSeeds},
		// 商队殿后：人牵驮驴，休息 / 走动各一张，驻扎是过夜的那一格
		CaravanSpecimen{Kind: "caravan", ID: "villagers-caravan-rest", Terrain: TerrainGrass, Setup: "rest"},
		CaravanSpecimen{Kind: "caravan", ID: "villagers-caravan-walk", Terrain: TerrainGrass, Setup: "walk"},
		CaravanSpecimen{Kind: "caravan", ID: "villagers-caravan-camp", Terrain: TerrainGrass, Setup: "camp"},
	}
}

// BuildGroundSpecimens 是生成四张地面样张（每次调用都自重算，结果确定）。
func BuildGroundSpecimens() []GroundSpecimen {
	out := make([]GroundSpecimen, 0, len(groundSheet))
	for _, entry := range groundSheet {
		terrain := sampleTerrain(entry.terrain)
		if entry.cover != "" {
			seed, covers := findCoverSeed(terrain, entry.cover)
			out = append(out, GroundSpecimen{
				Kind:    "ground",
				ID:      entry.element,
				Terrain: entry.terrain,
				Trees:   centerTrees(BuildTrees(terrain, seed, covers)),
				Rocks:   []RockPlacement{},
			})
			continue
		}
		count, ok := rockShowcaseCount[entry.terrain]
		if !ok {
			panic(fmt.Sprintf("specimen: %s has no rock range", entry.terrain))
		}
		out = append(out, GroundSpecimen{
			Kind:    "ground",
			ID:      entry.element,
			Terrain: entry.terrain,
			Trees:   []TreePlacement{},
			Rocks:   centerRocks(BuildRocks(terrain, findRockSeed(terrain, count))),
		})
	}
	return out
}
