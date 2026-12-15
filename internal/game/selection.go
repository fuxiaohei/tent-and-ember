// selection.go（TS game/driver.ts 里与 driver 同文件，合同 §B 允许拆出——本文件只放
// 选择卡片的数据与纯函数）：选中格的数据 TileSelection、切片视图 SelectionView、
// SelectionOf 与 DepleteResources。逐行照 TS selectionOf / depleteResources。
package game

import (
	"math"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
)

// JobView 是这一格工地的岗位（TS `{ required, assigned }`）。
type JobView struct {
	// Required 是动工所需工人数。
	Required int
	// Assigned 是已经上岗的人数。
	Assigned int
}

// FieldView 是这一格的莓果田（TS `field`；Crop/Stage 是 string 别名）。
type FieldView struct {
	// Crop 是种的作物。
	Crop sim.CropId
	// Stage 是哪一茬。
	Stage sim.CropStage
	// Progress 是长到熟的进度 0~1。
	Progress float64
	// Remaining 是还剩多少。
	Remaining float64
	// Harvesting 是是否在采。
	Harvesting bool
}

// GrowthView 是正在长的幼林（TS `growth`）。
type GrowthView struct {
	// Progress 是长的进度 0~1。
	Progress float64
}

// PauseView 是建成的生产建筑的暂停开关（TS `pause`）。
type PauseView struct {
	Paused bool
}

// UpgradeView 是 basecamp 升级按钮（TS `upgrade`）。
type UpgradeView struct {
	// Block 是卡住的那一项；"" ⇔ TS null = 可以升级（P2.4 惯例）。
	Block sim.UpgradeBlock
}

// InventoryView 是生产建筑的库存 / 上限（TS `inventory`，三个来源合成一份）。
// TS 可选字段按合同 §B.4 落位：字符串可选 → 空串 = absent；表可选 → nil = absent
// （注意区分「没有这项」与「空表」）。
type InventoryView struct {
	// Resource 是存的是什么资源。
	Resource string
	// Crop 是种植园才有：这一片现在种什么；"" ⇔ TS undefined。
	Crop sim.CropId
	// CropChoices 是种植园才有：能选哪几种；nil ⇔ TS undefined（空表 ⇔ 显式空）。
	CropChoices []string
	// Stored 是存了多少（harvest / farm 来源在 TS 已 Math.floor）。
	Stored   float64
	Capacity float64
	Full     bool
	// Exhausted 是木 / 石已经在范围里采空了：卡片与气泡据此给红色提示。
	// 只有采集（harvest）库存带这一项；nil ⇔ TS undefined（farm / process 缺席）。
	Exhausted *bool
	// Raws 是锯木厂 / 熏鱼坊才有：原料仓各条；nil ⇔ TS undefined（空表 ⇔ 显式空）。
	Raws []world.RawSlotView
	// PerHour 是采石坑才有：按覆盖内石头地形算的被动采石产速；nil ⇔ TS undefined（v0.4.8）。
	PerHour *float64
}

// StorageView 是营地 / 仓库的仓储（TS `storage`）。
type StorageView struct {
	// Total 是这一份仓储的合计。
	Total    float64
	Capacity float64
	// Stock 是分类明细。
	Stock sim.ResourceStock
	// Kinds 是明细列哪些资源：AGE II 前只有基础四种。
	Kinds []string
}

// TileSelection 是选中格的数据：驱动层交给 UI 的纯数据，不含查询方法
// （TS interface TileSelection）。TS 可选字段 → Go：对象可选（Field/Growth/Pause/
// Upgrade/Inventory/Storage/Job/Caravan）→ 指针（nil = absent）；字符串可选
// （Element/Building/Gathering）→ 空串 = absent。
type TileSelection struct {
	Coord sim.TileCoord
	// Parcel 是地块编号：1 = 主岛，2 起后续解锁块（v0.4.8 卡片坐标前缀）。
	Parcel  int
	Terrain sim.Terrain
	// Element 是地面上立着的东西；"" ⇔ TS undefined。
	Element sim.GroundElement
	// Building 是这一格上的建筑（商队出现点那格是 "caravan-post"）；"" ⇔ TS undefined。
	Building string
	// Serial 是建筑编号（同系按落位顺序 1 起，落位即定、升级不改号）；
	// 唯一建筑 / 没建筑是 nil ⇔ TS `serial?: number`。
	Serial *int
	// Caravan 是商队正驻在这一格：白天来访 "resting" / 过夜 "camped"（不在场不带）。
	// TS 是 `'resting' | 'camped'` 字符串联合；合同 §B.4 把它列进「对象可选 → 指针」，按合同落指针。
	Caravan *sim.CaravanStage
	// Job 是这一格工地的岗位：没有岗位要求的建筑不带。
	Job *JobView
	// Gathering 是这一格是某座生产场正在采的目标格：值是采的资源；"" ⇔ TS undefined。
	Gathering string
	// Inventory 是生产建筑的库存 / 上限。
	Inventory *InventoryView
	// Field 是莓果田。
	Field *FieldView
	// Growth 是正在长的幼林。
	Growth *GrowthView
	// Pause 是建成的生产建筑的暂停开关。
	Pause *PauseView
	// Upgrade 是 basecamp 升级按钮。
	Upgrade *UpgradeView
	// Storage 是营地 / 仓库的仓储。
	Storage *StorageView
	// Supply 是住址工具架读数与加成（AGE III 起，v0.4.8）。
	Supply *sim.SupplySummary
	// Resources 是这一格的资源合计（采集目标格已扣掉采走的部分）。
	Resources sim.TileResources
}

// TileGetter 是 SelectionView.Tiles 的最小面（*sim.TileMap 满足；测试 mock 用，
// TS 测试就是 mock TileMap）。
type TileGetter interface {
	Get(sim.TileCoord) (sim.TileInfo, bool)
}

// SelectionView 是选择卡片读得到的视图切片（TS `Pick<WorldView, …>`）：
// 夹具按它造，不用整份 WorldView。
type SelectionView struct {
	// Frame 是 Go 侧补字段：tileResourcesOf 鱼表键需要帧（同 GatherWorld.Frame 先例）。
	Frame       sim.TileFrame
	Tiles       TileGetter
	Props       *sim.MapProps
	Fish        *sim.FishMap
	Sites       []world.SiteView
	CaravanPost *sim.TileCoord
	Caravan     *world.CaravanView
	Stores      []world.StoreView
	Fields      []sim.FarmFieldView
	// CampUpgrade 是营地升级卡在哪一项："" ⇔ TS null = 可以升级。
	CampUpgrade string
	// Supplies 是住址工具架（v0.4.8）。
	Supplies []sim.HomeSupply
	// GreatCampUpgrade 是大营建镇卡在哪一项："" ⇔ TS null（v0.4.0）。
	GreatCampUpgrade string
	Experience       sim.ExperienceView
	Plantings        []world.PlantingView
}

// selectionViewOf 是 WorldView → SelectionView 的切片（TS 的 Pick 在 Go 侧手工摊平）。
func selectionViewOf(view *world.WorldView) SelectionView {
	return SelectionView{
		Frame:            view.Grid.Frame,
		Tiles:            view.Tiles,
		Props:            view.Props,
		Fish:             view.Fish,
		Sites:            view.Sites,
		CaravanPost:      view.CaravanPost,
		Caravan:          view.Caravan,
		Stores:           view.Stores,
		Fields:           view.Fields,
		CampUpgrade:      view.CampUpgrade,
		Supplies:         view.Supplies,
		GreatCampUpgrade: view.GreatCampUpgrade,
		Experience:       view.Experience,
		Plantings:        view.Plantings,
	}
}

// DepleteResources 把采集目标已经采走的部分从这一格资源里扣掉：
// 卡片显示的是目标格还剩多少（TS depleteResources，wood / stone 各扣一项，
// 其余（鱼）扣现值——TS 最后一个 fallback 就是鱼）。
func DepleteResources(resources sim.TileResources, kind string, remaining float64) sim.TileResources {
	// TS `Math.max(0, Math.min(value, remaining))`；remaining 已在 harvestViewOf 下取整。
	left := func(value int) int {
		return int(math.Max(0, math.Min(float64(value), remaining)))
	}
	out := resources
	if kind == "wood" {
		out.Wood = left(resources.Wood)
		return out
	}
	if kind == "stone" {
		out.Stone = left(resources.Stone)
		return out
	}
	if kind == "clay" {
		out.Clay = left(resources.Clay)
		return out
	}
	if kind == "metal" {
		out.Iron = left(resources.Iron)
		return out
	}
	out.Fish.Current = left(resources.Fish.Current)
	return out
}

// SelectionOf 是一格的选择数据：驱动层与测试共用（TS selectionOf）。
//
// 采集中（生产建筑的采集格）把已经采走的部分从那种资源里扣掉，并带上 Gathering
// （等于采的是什么）；props 里采完的格子树 / 石头已经没了，资源自然是 0。
// 图外交回 nil（TS null）。
func SelectionOf(view SelectionView, coord sim.TileCoord) *TileSelection {
	info, ok := view.Tiles.Get(coord)
	if !ok || !info.Inside {
		return nil
	}
	// 主格或附属格都算这一座（TS sameCoord(next.coord, coord) || annex 同格）
	var site *world.SiteView
	for i := range view.Sites {
		next := &view.Sites[i]
		if sim.SameCoord(&next.Coord, &coord) || next.HasAnnex(coord) {
			site = next
			break
		}
	}
	var serial *int
	if site != nil {
		bases := make([]sim.BuildSite, len(view.Sites))
		for i := range view.Sites {
			bases[i] = view.Sites[i].BuildSite
		}
		if n, ok := sim.BuildingSerialOf(bases, coord); ok {
			serial = &n
		}
	}
	var field *sim.FarmFieldView
	for i := range view.Fields {
		if sim.SameCoord(&view.Fields[i].Coord, &coord) {
			field = &view.Fields[i]
			break
		}
	}
	var store *world.StoreView
	for i := range view.Stores {
		if sim.SameCoord(&view.Stores[i].Coord, &coord) {
			store = &view.Stores[i]
			break
		}
	}
	required := 0
	if site != nil {
		required = sim.JobSlotsOf(site.Building)
	}
	// 采集目标挂在伐木场那条工地上，选中的是目标格，不是伐木场本身
	var gatheringSite *world.SiteView
	for i := range view.Sites {
		next := &view.Sites[i]
		if next.Harvest != nil && next.Harvest.Target != nil && sim.SameCoord(next.Harvest.Target, &coord) {
			gatheringSite = next
			break
		}
	}
	var harvest *world.HarvestView
	if gatheringSite != nil {
		harvest = gatheringSite.Harvest
	}
	// 暂停 / 没工人的场不算在采，目标格不标 Gathering
	gathering := ""
	if gatheringSite != nil && !gatheringSite.Paused && len(gatheringSite.Workers) > 0 && harvest != nil {
		gathering = harvest.Resource
	}
	resources := sim.TileResourcesOf(view.Props, view.Fish, view.Frame, coord)
	var planting *world.PlantingView
	for i := range view.Plantings {
		if sim.SameCoord(&view.Plantings[i].Coord, &coord) {
			planting = &view.Plantings[i]
			break
		}
	}

	parcel := info.Parcel
	if parcel == 0 {
		parcel = 1
	}
	out := &TileSelection{
		Coord:     coord,
		Parcel:    parcel,
		Terrain:   info.Terrain,
		Element:   info.Element,
		Serial:    serial,
		Resources: resources,
	}
	if site != nil {
		out.Building = site.Building
	}
	// 商队出现点那格也标建筑一栏：牌子就是那面旗（后写的覆盖前面的 building）
	if view.CaravanPost != nil && sim.SameCoord(view.CaravanPost, &coord) {
		out.Building = "caravan-post"
	}
	// 商队正驻在这一格（落脚格 + 歇脚 / 过夜两段）：卡片多一行 Caravan
	if view.Caravan != nil &&
		(view.Caravan.Stage == "resting" || view.Caravan.Stage == "camped") &&
		sim.SameCoord(&view.Caravan.Target, &coord) {
		stage := view.Caravan.Stage
		out.Caravan = &stage
	}
	if field != nil {
		out.Field = &FieldView{
			Crop:       field.Crop,
			Stage:      field.Stage,
			Progress:   field.Progress,
			Remaining:  field.Remaining,
			Harvesting: field.Harvesting,
		}
	}
	// TS `required === 0 || site === undefined || site.paused` 不带 job 行
	if required != 0 && site != nil && !site.Paused {
		out.Job = &JobView{Required: required, Assigned: len(site.Workers)}
	}
	out.Gathering = gathering
	if site != nil && site.Stage == "finished" && sim.IsPausable(site.Building) {
		out.Pause = &PauseView{Paused: site.Paused}
	}
	// TS：base-camp 主格看 campUpgrade、grand-camp 主格看 greatCampUpgrade（建镇）；
	// 否则看 site.lumberUpgrade（nil = 没解锁科技）
	switch {
	case site != nil && site.Building == "base-camp" && sim.SameCoord(&site.Coord, &coord):
		out.Upgrade = &UpgradeView{Block: view.CampUpgrade}
	case site != nil && site.Building == "grand-camp" && sim.SameCoord(&site.Coord, &coord):
		out.Upgrade = &UpgradeView{Block: view.GreatCampUpgrade}
	case site != nil && site.LumberUpgrade != nil:
		out.Upgrade = &UpgradeView{Block: *site.LumberUpgrade}
	case site != nil && site.QuarryUpgrade != nil:
		out.Upgrade = &UpgradeView{Block: *site.QuarryUpgrade}
	case site != nil && site.ResidenceUpgrade != nil:
		out.Upgrade = &UpgradeView{Block: *site.ResidenceUpgrade}
	}
	if planting != nil {
		out.Growth = &GrowthView{Progress: planting.Progress}
	}
	// 三个来源合成一个 inventory；TS 的条件展开后写覆盖先写（harvest → farm → process）
	if site != nil && site.Harvest != nil {
		exhausted := site.Harvest.Exhausted
		out.Inventory = &InventoryView{
			Resource:  site.Harvest.Resource,
			Stored:    math.Floor(site.Harvest.Stored),
			Capacity:  site.Harvest.Capacity,
			Full:      site.Harvest.Full,
			Exhausted: &exhausted,
		}
		// 采石坑：按覆盖里石头地形格数算被动采石产速（v0.4.8）
		if site.Building == "stone-yard" {
			if tm, ok := view.Tiles.(*sim.TileMap); ok {
				if radius, ok := sim.CoverageRadiusOf("stone-yard"); ok {
					perHour := sim.StonePitPerHour(tm, site.Coord, radius)
					out.Inventory.PerHour = &perHour
				}
			}
		}
	}
	if site != nil && site.Farm != nil {
		out.Inventory = &InventoryView{
			Resource:    "food",
			Crop:        site.Farm.Crop,
			CropChoices: site.Farm.CropChoices,
			Stored:      math.Floor(site.Farm.Stored),
			Capacity:    site.Farm.Capacity,
			Full:        site.Farm.Full,
		}
	}
	if site != nil && site.Process != nil {
		out.Inventory = &InventoryView{
			Resource: site.Process.Product,
			Stored:   site.Process.Stored,
			Capacity: site.Process.Capacity,
			Full:     site.Process.Full,
			Raws:     site.Process.Raws,
		}
	}
	if site != nil && view.Supplies != nil && sim.SameCoord(&site.Coord, &coord) {
		if supply := sim.HomeSupplyAt(view.Supplies, site.Coord); supply != nil && view.Experience.Age >= 3 {
			summary := sim.SupplySummaryOf(*supply)
			out.Supply = &summary
		}
	}
	if store != nil {
		kinds := []string{}
		for _, row := range sim.ResourceRowsOf(view.Experience.Age) {
			for _, kind := range row {
				if sim.IsStoredResourceKind(kind) {
					kinds = append(kinds, kind)
				}
			}
		}
		out.Storage = &StorageView{
			Total:    store.Total,
			Capacity: store.Capacity,
			Stock:    store.Stock,
			Kinds:    kinds,
		}
	}
	// 采到的那部分已经从树 / 石头 / 鱼里扣走：卡片显示目标格还剩多少
	if harvest == nil {
		out.Resources = resources
	} else {
		out.Resources = DepleteResources(resources, harvest.Resource, harvest.Remaining)
	}
	return out
}
