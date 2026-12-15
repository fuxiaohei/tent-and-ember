package home

// tilecard.go：右下角地块信息卡（TS TileInfoCard 562 行，5.4-2）。
//
// 选中格的读数 + 卡片自己的操作与名单，顺序照 TS：坐标 → 地形（+ 冻结）→ 建筑 →
// 商队 → 田 → 幼林 → 库存（原料 / 作物下拉 / 产出）→ 仓储 → 状态 → 地表 →
// 资源合计 → 暂停钮 → 升级钮 → 工人 / 居民 / 客人三块。
//
// 重建口径（P5.4 快慢信号教训）：整卡是一棵 core.Dynamic，只读自己的 data 信号
// （选中格读数，真变了才 Set）+ 语言 + 作物下拉开合——不挂 HUD 慢树，资源每帧
// 微变不牵卡片重建。名字可点选人 / 建筑名可点选格，操作只发回调，命令进 driver。
//
// 动画口径（5.7-2）：仓储折叠箭头 = Style.Transition（transform .15s）；
// 「采集中」呼吸 = core.Motion 关键帧（Motion 建在 TileCard 函数体长命作用域）；
// hover 过渡去动画（账本 25）。
//
// 接线口径：data 由壳（root.go）逐帧从世界快照派生——residents/workers 按住户/
// 工作地过滤村民名册，guests 是 phase=waiting 的门外客人，focus 是选中人名片。

import (
	"fmt"
	"strconv"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
	"tiny-town-go/internal/ui/widgets"
)

// PersonBrief 名单上一个人（头像 + 名字；TS `Villager` 的卡片子集）。
type PersonBrief struct {
	ID   int
	Name string
	Seed uint32
}

// GuestsBrief 门外等答复的客人（TS homeSnapshot 的 guests 信号形状）。
type GuestsBrief struct {
	People []world.GuestPerson
	Note   string // 「等答复：还剩 N 小时」（壳算好，卡片只显示）
}

// TileCardData 是地块卡的全部读数（TS TileInfoCardProps）。
type TileCardData struct {
	Sel          game.TileSelection
	Frozen       bool                        // 冬天冻住的湖面：地形值下补一行
	Workers      []PersonBrief               // 在这一格上工的人
	HomeCapacity *int                        // 这格是住处：可住人数；nil = 不是
	Residents    []PersonBrief               // 住这一格的人
	Guests       *GuestsBrief                // 门外客人（中心在等答复）；nil = 没有
	Focus        *world.SelectedVillagerView // 高亮中的那个人（名片读数）
	Standalone   bool                        // 没选格、只选了人：独立人物卡（TS tile()===null 分支）
}

// TileCardActions 是地块卡回调（TS TileInfoCardProps 的 on*）。
type TileCardActions struct {
	TogglePause  func()                    // 暂停 / 恢复生产建筑
	Upgrade      func()                    // 升级 / 建镇
	CropChange   func(crop string)         // 种植园换作物
	PickVillager func(id int)              // 点名字选中那个人（再点收起）
	ShowTile     func(coord sim.TileCoord) // 点建筑名选中那一格
	SettleGuests func(decision string)     // 都收下（accept）/ 都请回（reject）
}

// TileCard 建右下角地块卡。data 是选中格读数信号、cropOpen 是作物下拉开合、
// storageOpen 是仓储明细开合（TS <details> 默认收起）。
func TileCard(cx *core.Scope, data *core.Signal[*TileCardData], cropOpen, storageOpen *core.Signal[bool], a TileCardActions) core.Node {
	// 采集呼吸（CSS .home_tile-gathering home-tile-gathering 1.4s ease-in-out
	// infinite：opacity 1→0.35→1）——建在长命作用域：卡片读数变就重建，循环
	// 建在里面会每次从头播（相位跳变）。
	gathering := core.NewMotion(cx, nil)
	widgets.LoopMotion(cx, gathering, core.MotionSpec{
		Tracks: []core.MotionTrack{{Channel: core.MotionOpacity, Stops: core.Stops(1, 0.35, 1)}},
		Timing: core.KeyframeTiming{Duration: 1400 * time.Millisecond, Easing: core.BezierEasing(core.EaseInOut),
			Iterations: core.Forever},
	})
	return core.Dynamic(func(*core.Scope) core.Node {
		d := data.Get()
		if d == nil {
			return core.View{}
		}
		t := i18n.T()
		sel := d.Sel
		// 独立人物卡：只有头像 + 名片（TS VillagerCard 套壳）
		if d.Standalone {
			if d.Focus == nil {
				return core.View{}
			}
			return core.View{
				TestID:   "hud-tile-card",
				Role:     core.RoleStatus, // TS TileInfoCard role="status"
				Style:    tileCardStyle(),
				Children: []core.Node{villagerInfo(*d.Focus, a)},
			}
		}
		children := []core.Node{
			tileTitleRow(t, sel.Parcel, sel.Coord),
			tileTerrainRow(t, d),
		}
		if sel.Building != "" {
			children = append(children, tileRow(t.Tile.Building,
				core.Text{Content: i18n.BuildingValue(t.Assets.Buildings[sel.Building], sel.Serial), Style: tileValueText()}))
		}
		if sel.Caravan != nil {
			children = append(children, tileRow(t.Tile.Caravan,
				core.Text{Content: t.Tile.CaravanValue[*sel.Caravan], Style: tileValueText()}))
		}
		if sel.Field != nil {
			children = append(children, tileFieldRows(t, sel.Field)...)
		}
		if sel.Growth != nil {
			children = append(children, tileGrowthRows(t, sel.Growth)...)
		}
		if sel.Inventory != nil {
			children = append(children, tileInventoryRows(t, sel, cropOpen, a)...)
		}
		if sel.Storage != nil {
			children = append(children, tileStorageRows(t, sel.Storage, storageOpen)...)
		}
		if (sel.Pause != nil && sel.Pause.Paused) || exhaustedText(t, sel.Inventory) != "" || sel.Gathering != "" ||
			(sel.Field != nil && sel.Field.Harvesting) {
			children = append(children, tileStatusRow(t, sel, gathering))
		}
		if sel.Element != "" {
			children = append(children, tileRow(t.Tile.Element,
				core.Text{Content: t.Tile.ElementName[string(sel.Element)], Style: tileValueText()}))
		}
		if res := tileResourcesRow(t, sel); res != nil {
			children = append(children, res)
		}
		if sel.Pause != nil {
			children = append(children, tilePauseButton(t, sel, a))
		}
		if sel.Upgrade != nil {
			children = append(children, tileUpgradeButton(t, sel, a)...)
		}
		if sel.Job != nil {
			children = append(children, tilePeopleBlock(t, t.Tile.Workers, d.Workers, d, a,
				tileWorkersNote(t, sel.Job)))
		}
		if sel.Supply != nil {
			children = append(children, tileSupplyBlock(t, *sel.Supply))
		}
		if d.HomeCapacity != nil {
			note := fmt.Sprintf(t.Tile.ResidentsFmt, len(d.Residents), *d.HomeCapacity)
			children = append(children, tilePeopleBlock(t, note, d.Residents, d, a, ""))
		}
		if d.Guests != nil && len(d.Guests.People) > 0 {
			children = append(children, tileGuestsBlock(t, d, a))
		}
		return core.View{
			TestID:   "hud-tile-card",
			Role:     core.RoleStatus, // TS TileInfoCard role="status"
			Style:    tileCardStyle(),
			Children: children,
		}
	})
}

// tileTitleRow 是坐标标题（「格 地块号,列,行」：数值 19px 加粗；v0.4.8 加地块号前缀）。
func tileTitleRow(t i18n.Strings, parcel int, coord sim.TileCoord) core.Node {
	if parcel <= 0 {
		parcel = 1
	}
	return core.View{
		Style: core.Style{Direction: core.Row, JustifyContent: core.JustifySpaceBetween, AlignItems: core.AlignBaseline},
		Children: []core.Node{
			core.Text{Content: t.Tile.Label, Style: tileTitleText()},
			core.View{
				Style: core.Style{Direction: core.Row, AlignItems: core.AlignBaseline},
				Children: []core.Node{
					core.Text{Content: strconv.Itoa(parcel), Style: tileCoordText()},
					core.Text{Content: t.Tile.Separator, Style: tileCoordText()},
					core.Text{Content: strconv.Itoa(coord.Col), Style: tileCoordText()},
					core.Text{Content: t.Tile.Separator, Style: tileCoordText()},
					core.Text{Content: strconv.Itoa(coord.Row), Style: tileCoordText()},
				},
			},
		},
	}
}

// tileTerrainRow 是地形行：冻结的湖面在地形值下面补一行淡蓝提示。
func tileTerrainRow(t i18n.Strings, d *TileCardData) core.Node {
	values := []core.Node{core.Text{Content: t.Tile.TerrainName[string(d.Sel.Terrain)], Style: tileValueText()}}
	if d.Frozen {
		values = append(values, core.Text{Content: t.Tile.Frozen, Style: tileFrozenText()})
	}
	return tileRow(t.Tile.Terrain, core.View{
		Style:    core.Style{Direction: core.Column, AlignItems: core.AlignEnd, Gap: 1},
		Children: values,
	})
}

// tileFieldRows 是莓果田两行：作物 · 茬口 + 生长进度条（熟了不画条）。
func tileFieldRows(t i18n.Strings, field *game.FieldView) []core.Node {
	value := fmt.Sprintf(t.Tile.CropValueFmt,
		t.Tile.CropType[string(field.Crop)], t.Assets.CropStages[field.Stage])
	rows := []core.Node{tileRow(t.Tile.Crop, core.Text{Content: value, Style: tileValueText()})}
	if field.Stage == "sown" || field.Stage == "growing" {
		rows = append(rows, tileCropBar(field.Progress))
	}
	return rows
}

// tileGrowthRows 是幼林一行 + 进度条。
func tileGrowthRows(t i18n.Strings, growth *game.GrowthView) []core.Node {
	percent := int(jsRoundLocal(growth.Progress * 100))
	return []core.Node{
		tileRow(t.Tile.YoungTrees,
			core.Text{Content: fmt.Sprintf(t.Tile.GrowthFmt, percent), Style: tileValueText()}),
		tileCropBar(growth.Progress),
	}
}

// tileInventoryRows 是生产建筑的库存段：原料仓各条 → 作物行（下拉）→ 产出读数。
func tileInventoryRows(t i18n.Strings, sel game.TileSelection, cropOpen *core.Signal[bool], a TileCardActions) []core.Node {
	inventory := sel.Inventory
	rows := []core.Node{}
	// 锯木厂 / 熏鱼坊：先看原料仓各条
	for _, raw := range inventory.Raws {
		value := fmt.Sprintf(t.Tile.InventoryFmt, tileNum(raw.Stored), tileNum(raw.Capacity))
		rows = append(rows, tileRow(t.Resources.Name[raw.Kind], core.Text{Content: value, Style: tileValueText()}))
	}
	// 种植园：先说种的是什么；能选两种以上时换成下拉（没买 Corn 科技就还是一行文字）
	if inventory.Crop != "" {
		var value core.Node
		if len(inventory.CropChoices) > 1 {
			value = CropSelect(inventory.CropChoices, inventory.Crop, cropOpen, func() {}, a.CropChange)
		} else {
			value = core.Text{Content: t.Tile.CropType[string(inventory.Crop)], Style: tileValueText()}
		}
		rows = append(rows, core.View{
			Style: core.Style{
				Direction:      core.Row,
				JustifyContent: core.JustifySpaceBetween,
				AlignItems:     core.AlignCenter,
				Margin:         core.Edges{Top: tileRowGap},
				Padding:        core.Edges{Top: tileRowGap},
				Borders:        core.Edges{Top: 1},
				BorderColor:    core.RGB(tokens.SepLine),
			},
			Children: []core.Node{core.Text{Content: t.Tile.Crop, Style: tileKeyText()}, value},
		})
	}
	// 行名就是采出来的资源：Wood / Stone，两块地一眼分得开
	text := fmt.Sprintf(t.Tile.InventoryFmt, tileNum(inventory.Stored), tileNum(inventory.Capacity))
	var value core.Node = core.Text{Content: text, Style: tileValueText()}
	if inventory.Full {
		value = core.View{
			Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 5},
			Children: []core.Node{icons.Icon("Alert", 14), value},
		}
	}
	rows = append(rows, tileRow(t.Resources.Name[inventory.Resource], value))
	// 采石坑：按地形被动挖石的产速（如 "石头 0.17/h"）
	if inventory.PerHour != nil {
		rows = append(rows, tileRow(t.Tile.Rate,
			core.Text{Content: i18n.RateValue(t.Resources.Name[inventory.Resource], *inventory.PerHour), Style: tileValueText()}))
	}
	return rows
}

// tileStorageRows 是营地 / 仓库的仓储：合计一行（点它开合明细）+ 明细网格
// （TS <details>：默认收起，箭头 ▸ 开时转 90°）。
func tileStorageRows(t i18n.Strings, storage *game.StorageView, open *core.Signal[bool]) []core.Node {
	text := fmt.Sprintf(t.Tile.StorageFmt,
		sim.FormatResource(storage.Total), sim.FormatResource(storage.Capacity))
	var value core.Node = core.Text{Content: text, Style: tileValueText()}
	if storage.Total >= storage.Capacity {
		value = core.View{
			Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 5},
			Children: []core.Node{icons.Icon("Alert", 14), value},
		}
	}
	summary := core.View{
		TestID: "hud-tile-storage-toggle",
		Style: core.Style{
			Direction:      core.Row,
			JustifyContent: core.JustifySpaceBetween,
			AlignItems:     core.AlignBaseline,
			Gap:            16,
			Margin:         core.Edges{Top: tileRowGap},
			Padding:        core.Edges{Top: tileRowGap},
			Borders:        core.Edges{Top: 1},
			BorderColor:    core.RGB(tokens.SepLine),
			PointerEvents:  core.PointerEventsOn,
		},
		OnPress: func(core.PressEvent) {
			open.Set(!open.Get())
		},
		Children: []core.Node{
			core.View{
				Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 6},
				Children: []core.Node{core.Text{Content: t.Tile.Storage, Style: tileKeyText()}, tileStorageCaret(open)},
			},
			value,
		},
	}
	if !open.Get() {
		return []core.Node{summary}
	}
	// 明细两列（TS .home_tile-stock grid 2 列：行距 5 / 列距 14）
	rows := []core.Node{}
	row := []core.Node{}
	for _, kind := range storage.Kinds {
		row = append(row, core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 7, FlexGrow: 1, FlexBasis: core.Pt(0)},
			Children: []core.Node{
				core.SVGView{SVG: icons.ResourceSVG(kind), Style: core.Style{Width: core.Pt(14), Height: core.Pt(14)}},
				core.Text{Content: sim.FormatResource(storage.Stock.At(kind)), Style: tileValueText()},
			},
		})
		if len(row) == 2 {
			rows = append(rows, core.View{Style: core.Style{Direction: core.Row, Gap: 14}, Children: row})
			row = nil
		}
	}
	if len(row) > 0 {
		// 落单一项也只占半列（TS grid 恒两列）
		row = append(row, core.View{Style: core.Style{FlexGrow: 1, FlexBasis: core.Pt(0)}})
		rows = append(rows, core.View{Style: core.Style{Direction: core.Row, Gap: 14}, Children: row})
	}
	return []core.Node{summary, core.View{
		Style:    core.Style{Direction: core.Column, Gap: 5, Margin: core.Edges{Top: 7}},
		Children: rows,
	}}
}

// tileStorageCaret 是仓储的展开箭头（TS summary .home_tile-key::after '▸'，
// 开时 rotate(90deg)）。
func tileStorageCaret(open *core.Signal[bool]) core.Node {
	return core.Text{
		Content: "▸",
		StyleFunc: func() core.Style {
			s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0xb4b4bb))
			// 开合旋转过渡（TS .home_tile-storage summary::after transition: transform .15s ease）
			s.Transition = core.Transition{Duration: 150 * time.Millisecond, Easing: core.Ease, Properties: core.TransitionTransform}
			if open.Get() {
				s.Transforms = mustTileTransform("rotate(90deg)")
			}
			return s
		},
	}
}

// mustTileTransform 解析 CSS transform（下拉箭头同款）。
func mustTileTransform(css string) []core.TransformStep {
	out, err := core.ParseTransform(css)
	if err != nil {
		panic("home: transform 解析失败：" + css + "：" + err.Error())
	}
	return out
}

// tileStatusRow 是状态行：暂停 / 采空红字 / 采集中 / 田在采。
// 采集呼吸条件同 TS（'home_tile-gathering': !paused && exhausted === null）。
func tileStatusRow(t i18n.Strings, sel game.TileSelection, gathering *core.Motion) core.Node {
	paused := sel.Pause != nil && sel.Pause.Paused
	exhausted := exhaustedText(t, sel.Inventory)
	text, style := t.Tile.Gathering, tileValueText()
	switch {
	case paused:
		text = t.Tile.Paused
	case exhausted != "":
		text, style = exhausted, tileWarningText()
	}
	if !paused && exhausted == "" {
		style.Animated = gathering.Style()
	}
	return tileRow(t.Tile.Status, core.Text{Content: text, Style: style})
}

// tileResourcesRow 是资源合计行：食物（田剩量）/ 木 / 石 / 黏土 / 铁矿石 / 鱼，
// 为 0 的项不进来；矿点余量按地表同名、下降符号挂对应采集资源（v0.4.8）。
func tileResourcesRow(t i18n.Strings, sel game.TileSelection) core.Node {
	type resourceItem struct {
		kind    string // 图标资源键
		name    string
		text    string
		falling bool
	}
	items := []resourceItem{}
	fieldRemaining := 0.0
	fieldHarvesting := false
	if sel.Field != nil {
		fieldRemaining = sel.Field.Remaining
		fieldHarvesting = sel.Field.Harvesting
	}
	if fieldRemaining > 0 {
		items = append(items, resourceItem{kind: "food", name: t.Resources.Name["food"], text: sim.FormatResource(fieldRemaining), falling: fieldHarvesting})
	}
	if sel.Resources.Wood > 0 {
		items = append(items, resourceItem{kind: "wood", name: t.Resources.Name["wood"], text: sim.FormatResource(float64(sel.Resources.Wood)), falling: sel.Gathering == "wood"})
	}
	if sel.Resources.Stone > 0 {
		items = append(items, resourceItem{kind: "stone", name: t.Resources.Name["stone"], text: sim.FormatResource(float64(sel.Resources.Stone)), falling: sel.Gathering == "stone"})
	}
	if sel.Resources.Clay > 0 {
		items = append(items, resourceItem{kind: "clay", name: t.Tile.ElementName["clay"], text: sim.FormatResource(float64(sel.Resources.Clay)), falling: sel.Gathering == "clay"})
	}
	if sel.Resources.Iron > 0 {
		items = append(items, resourceItem{kind: "iron-ore", name: t.Tile.ElementName["iron-ore"], text: sim.FormatResource(float64(sel.Resources.Iron)), falling: sel.Gathering == "metal"})
	}
	if sel.Resources.Fish.Cap > 0 {
		text := sim.FormatResource(float64(sel.Resources.Fish.Current)) + "/" + sim.FormatResource(float64(sel.Resources.Fish.Cap))
		items = append(items, resourceItem{kind: "fish", name: t.Resources.Name["fish"], text: text, falling: sel.Gathering == "fish"})
	}
	if len(items) == 0 {
		return nil
	}
	full := make([]core.Node, 0, len(items))
	for _, item := range items {
		var icon core.Node
		if item.kind == "iron-ore" {
			icon = icons.Icon("IronOre", 16)
		} else {
			icon = core.SVGView{SVG: icons.ResourceSVG(item.kind), Style: core.Style{Width: core.Pt(16), Height: core.Pt(16)}}
		}
		parts := []core.Node{core.Text{Content: item.text, Style: tileValueText()}}
		if item.falling {
			parts = append(parts, icons.Icon("TrendDown", 14))
		}
		label := fmt.Sprintf(t.Tile.ResourceItemFmt, item.name, item.text)
		full = append(full, core.View{
			Label:   label,
			Tooltip: core.Text{Content: label},
			Style:   core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 5},
			Children: append([]core.Node{icon}, core.View{
				Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 4},
				Children: parts,
			}),
		})
	}
	return core.View{
		Style: core.Style{
			Direction:      core.Row,
			JustifyContent: core.JustifySpaceBetween,
			AlignItems:     core.AlignCenter,
			Gap:            16,
			Margin:         core.Edges{Top: tileRowGap},
			Padding:        core.Edges{Top: tileRowGap},
			Borders:        core.Edges{Top: 1},
			BorderColor:    core.RGB(tokens.SepLine),
		},
		Children: []core.Node{
			core.Text{Content: t.Tile.Resources, Style: tileKeyText()},
			core.View{Style: core.Style{Direction: core.Row, Wrap: core.Wrap, Gap: 12, AlignItems: core.AlignCenter}, Children: full},
		},
	}
}

// tilePauseButton 是暂停 / 恢复按钮（TS .home_tile-pause）。
func tilePauseButton(t i18n.Strings, sel game.TileSelection, a TileCardActions) core.Node {
	paused := sel.Pause.Paused
	label := t.Tile.Pause
	if paused {
		label = t.Tile.Resume
	}
	return core.View{
		TestID:   "hud-tile-pause",
		Label:    fmt.Sprintf(t.Tile.PauseAriaFmt, label, i18n.BuildingValue(t.Assets.Buildings[sel.Building], sel.Serial)),
		Style:    tileActionButtonStyle(false),
		OnPress:  func(core.PressEvent) { a.TogglePause() },
		Children: []core.Node{core.Text{Content: label, Style: tileValueText()}},
	}
}

// upgradeKind 是升级的五种（TS UpgradeKind）：营地升大营 / 大营建镇 / 伐木场升林场 /
// 采石场升石料场 / 居所升石院居所（v0.4.8）。
func upgradeKind(building string) string {
	switch building {
	case "lumber-camp":
		return "lumber"
	case "quarry":
		return "quarry"
	case "residence":
		return "residence"
	case "grand-camp":
		return "great"
	default:
		return "camp"
	}
}

// tileUpgradeButton 是升级按钮 + 缺项提示（TS .home_tile-upgrade/-need）。
func tileUpgradeButton(t i18n.Strings, sel game.TileSelection, a TileCardActions) []core.Node {
	kind := upgradeKind(sel.Building)
	need := sel.Upgrade.Block
	disabled := need != ""
	label := t.Build.Upgrade
	switch kind {
	case "lumber":
		label = t.Build.UpgradeLumber
	case "quarry":
		label = t.Build.UpgradeQuarry
	case "residence":
		label = t.Build.UpgradeResidence
	case "great":
		label = t.Build.UpgradeGreat
	}
	// 条件一行：数字从数值表取（伐木场 / 采石场升级免费不带；住宅只木石；建镇多木板）
	free := kind == "lumber" || kind == "quarry"
	tooltip := ""
	if !free {
		switch kind {
		case "great":
			cost := sim.GreatCampUpgradeCost
			tooltip = fmt.Sprintf(t.Build.UpgradeGreatHintFmt, sim.ExperienceMax,
				cost["wood"], cost["stone"], cost["food"], cost["plank"])
		case "residence":
			cost := sim.ResidenceUpgradeCost
			tooltip = fmt.Sprintf(t.Build.UpgradeResidenceHintFmt, cost["wood"], cost["stone"])
		default:
			cost := sim.CampUpgradeCost
			tooltip = fmt.Sprintf(t.Build.UpgradeHintFmt, sim.ExperienceMax,
				cost["wood"], cost["stone"], cost["food"])
		}
	}
	aria := label
	if !free {
		aria = label + " — " + tooltip
	}
	nodes := []core.Node{core.View{
		TestID:  "hud-tile-upgrade",
		Label:   aria, // 条件一行进读屏（TS title + aria-label）
		Tooltip: core.Text{Content: tooltip},
		Style:   tileActionButtonStyle(disabled),
		OnPress: func(core.PressEvent) {
			if !disabled {
				a.Upgrade()
			}
		},
		Children: []core.Node{core.Text{Content: label, Style: func() core.Style {
			s := tileValueText()
			if disabled {
				s.Color = core.RGB(tokens.TextFaint)
			}
			return s
		}()}},
	}}
	if disabled {
		nodes = append(nodes, core.Text{
			Content: upgradeNeedText(t, need, kind),
			Style:   tileUpgradeNeedText(),
		})
	}
	return nodes
}

// tileSupplyBlock 是居住建筑的工具架：三类资源数量 + 住民效率加成（v0.4.8）。
func tileSupplyBlock(t i18n.Strings, supply sim.SupplySummary) core.Node {
	head := core.View{
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignBaseline, JustifyContent: core.JustifySpaceBetween, Gap: 16},
		Children: []core.Node{
			core.Text{Content: t.Tile.Supplies, Style: tileKeyText()},
			core.Text{Content: fmt.Sprintf(t.Tile.SupplyBonusValueFmt, int(jsRoundLocal((supply.Bonus-1)*100))), Style: tileValueText()},
		},
	}
	items := []core.Node{}
	for _, kind := range sim.HomeSupplyKinds {
		count := supply.Plank
		if kind == "brick" {
			count = supply.Brick
		} else if kind == "tools" {
			count = supply.Tools
		}
		text := sim.FormatResource(float64(count))
		label := fmt.Sprintf(t.Tile.ResourceItemFmt, t.Resources.Name[kind], text)
		items = append(items, core.View{
			Label:   label,
			Tooltip: core.Text{Content: label},
			Style:   core.Style{Direction: core.Row, AlignItems: core.AlignCenter, JustifyContent: core.JustifyCenter, Gap: 6},
			Children: []core.Node{
				core.SVGView{SVG: icons.ResourceSVG(kind), Style: core.Style{Width: core.Pt(16), Height: core.Pt(16)}},
				core.Text{Content: text, Style: tileValueText()},
			},
		})
	}
	return core.View{
		Style: core.Style{
			Direction:   core.Column,
			Gap:         tilePeopleGap,
			Margin:      core.Edges{Top: tileRowGap},
			Padding:     core.Edges{Top: tileRowGap},
			Borders:     core.Edges{Top: 1},
			BorderColor: core.RGB(tokens.SepLine),
		},
		Children: []core.Node{
			head,
			core.View{Style: core.Style{
				Display:             core.DisplayGrid,
				GridTemplateColumns: core.GridTracks("1fr 1fr 1fr"), // 3 列（tileSupplyColumns）
				AlignItems:          core.AlignCenter,
			}, Children: items},
		},
	}
}

// upgradeNeedText 是升级缺项一行：数字从数值表取，各座用自己那两句话
// （TS upgradeNeedText）。
func upgradeNeedText(t i18n.Strings, block sim.UpgradeBlock, kind string) string {
	need := t.Build.UpgradeNeed
	switch block {
	case "not-finished":
		switch kind {
		case "lumber":
			return need.LumberNotFinished
		case "quarry":
			return need.QuarryNotFinished
		case "residence":
			return need.ResidenceNotFinished
		case "great":
			return need.GreatNotFinished
		default:
			return need.NotFinished
		}
	case "experience":
		return fmt.Sprintf(need.ExperienceFmt, sim.ExperienceMax)
	case "no-annex":
		switch kind {
		case "lumber":
			return need.LumberNoAnnex
		case "quarry":
			return need.QuarryNoAnnex
		case "residence":
			return need.ResidenceNoAnnex
		case "great":
			return need.GreatNoAnnex
		default:
			return need.NoAnnex
		}
	}
	cost := sim.CampUpgradeCost
	switch kind {
	case "great":
		cost = sim.GreatCampUpgradeCost
	case "residence":
		cost = sim.ResidenceUpgradeCost
	}
	amount := cost[string(block)]
	return fmt.Sprintf(need.ResourceFmt, amount, t.Resources.Name[string(block)])
}

// tileWorkersNote 是工人块的缺员红字（缺 0 不带）。
func tileWorkersNote(t i18n.Strings, job *game.JobView) string {
	if job.Assigned >= job.Required {
		return ""
	}
	if job.Assigned == 0 {
		return t.Tile.NoWorkers
	}
	return fmt.Sprintf(t.Tile.MissingWorkersFmt, job.Required-job.Assigned)
}

// tilePeopleBlock 是人名单一块（工人 / 居民共用）：头像 + 名字可点，被选中那个人
// 在下面就地展开名片。title 是块标题行字；note 是缺员红字（可空）。
func tilePeopleBlock(t i18n.Strings, title string, people []PersonBrief, d *TileCardData, a TileCardActions, note string) core.Node {
	entries := []core.Node{}
	for _, person := range people {
		entries = append(entries, tilePersonButton(person, d, a))
	}
	// 名单两列排（TS .home_tile-people grid 2 列：行距 7 / 列距 14）
	rows := []core.Node{}
	row := []core.Node{}
	for _, entry := range entries {
		row = append(row, entry)
		if len(row) == 2 {
			rows = append(rows, core.View{Style: core.Style{Direction: core.Row, Gap: 14}, Children: row})
			row = nil
		}
	}
	if note != "" {
		row = append(row, core.Text{Content: note, Style: tileWarningText()})
	}
	if len(row) > 0 {
		// 落单项只占半格（TS grid 恒两列）
		row = append(row, core.View{Style: core.Style{FlexGrow: 1, FlexBasis: core.Pt(0)}})
		rows = append(rows, core.View{Style: core.Style{Direction: core.Row, Gap: 14}, Children: row})
	}
	children := []core.Node{
		core.Text{Content: title, Style: tileKeyText()},
		core.View{Style: core.Style{Direction: core.Column, Gap: tilePeopleGap}, Children: rows},
	}
	if d.Focus != nil {
		children = append(children, core.View{
			Style: core.Style{
				Margin:      core.Edges{Top: tileRowGap},
				Padding:     core.Edges{Top: tileRowGap},
				Borders:     core.Edges{Top: 1},
				BorderColor: core.RGB(tokens.SepLine),
			},
			Children: []core.Node{villagerInfo(*d.Focus, a)},
		})
	}
	return core.View{
		Style: core.Style{
			Direction:   core.Column,
			Gap:         tilePeopleGap,
			Margin:      core.Edges{Top: tileRowGap},
			Padding:     core.Edges{Top: tileRowGap},
			Borders:     core.Edges{Top: 1},
			BorderColor: core.RGB(tokens.SepLine),
		},
		Children: children,
	}
}

// tilePersonButton 是名单上一个人：头像 + 名字，点了选中（再点收起）。
func tilePersonButton(person PersonBrief, d *TileCardData, a TileCardActions) core.Node {
	focused := d.Focus != nil && d.Focus.ID == person.ID
	return core.View{
		TestID: "hud-tile-person-" + strconv.Itoa(person.ID),
		Style: func() core.Style {
			s := core.Style{
				Direction:    core.Row,
				AlignItems:   core.AlignCenter,
				Gap:          tilePeopleGap,
				Padding:      core.Symmetric(4, 8),
				BorderWidth:  1,
				BorderColor:  core.RGBA(0xffffff, 0), // TS 1px transparent
				CornerRadius: 10,
				FlexGrow:     1, // 两列等分（TS grid 1fr）
				FlexBasis:    core.Pt(0),
			}
			if focused {
				s.BorderColor = core.RGB(0x94a3b8) // .home_tile-person-on
			}
			s.FocusVisible = tokens.FocusRing(tokens.FocusBlue, 0) // :focus-visible #3b82f6
			return s
		}(),
		OnPress:  func(core.PressEvent) { a.PickVillager(person.ID) },
		Children: []core.Node{VillagerAvatar(person.Seed, 28), core.Text{Content: person.Name, Style: tileValueText()}},
	}
}

// villagerSupplyText 是名片上的住址工具加成读数（AGE III 起；没有工具架返回空串）。
func villagerSupplyText(t i18n.Strings, v world.SelectedVillagerView) string {
	if v.Supply == nil {
		return ""
	}
	return fmt.Sprintf(t.Villager.SupplyValueFmt, int(jsRoundLocal((v.Supply.Bonus-1)*100)))
}

// villagerInfo 是名片块（TS VillagerInfo，5.8 VillagerCard 的内芯，地块卡就地展开用）：
// 头像 + 名字 + 心情 + 特质 + 愿望 + 住处 / 工作两行（建筑名可点跳格）。
func villagerInfo(v world.SelectedVillagerView, a TileCardActions) core.Node {
	t := i18n.T()
	trait := sim.TraitOf(v.Seed)
	band := sim.MoodBandOf(v.Mood)
	moodText := fmt.Sprintf("%s %d", t.Mood.Band[band], int(jsRoundLocal(v.Mood)))
	if band == sim.MoodLeaving {
		moodText += " · " + t.Mood.LeavingNote
	}
	children := []core.Node{
		core.View{
			Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 12, Margin: core.Edges{Bottom: 2}},
			Children: []core.Node{VillagerAvatar(v.Seed, 48), core.Text{Content: v.Name, Style: tilePersonNameText()}},
		},
		tileRow(t.Mood.Label, core.Text{Content: moodText, Style: tileValueText()}),
		tileRow(t.Villager.Trait, core.Text{Content: t.Traits.Name[trait], Style: tileValueText()}),
		core.Text{Content: t.Traits.Blurb[trait], Style: tileBlurbText()},
	}
	if v.Wish != nil {
		building := ""
		if v.Wish.Building != "" {
			building = t.Assets.Buildings[string(v.Wish.Building)]
		}
		children = append(children, tileRow(t.Petition.Label,
			core.Text{Content: t.PetitionWishText(string(v.Wish.Kind), building), Style: tileValueText()}))
	}
	children = append(children,
		tileRow(t.Villager.LivesAt, tileLinkButton(
			i18n.BuildingValue(t.Assets.Buildings[v.Home.Building], v.Home.Serial),
			func() { a.ShowTile(v.Home.Coord) })))
	if text := villagerSupplyText(t, v); text != "" {
		children = append(children, tileRow(t.Villager.Supply, core.Text{Content: text, Style: tileValueText()}))
	}
	children = append(children,
		tileRow(t.Villager.WorksAt, func() core.Node {
			if v.Workplace == nil {
				return core.Text{Content: t.Villager.Idle, Style: tileValueText()}
			}
			return tileLinkButton(
				i18n.BuildingValue(t.Assets.Buildings[v.Workplace.Building], v.Workplace.Serial),
				func() { a.ShowTile(v.Workplace.Coord) })
		}()))
	return core.View{Style: core.Style{Direction: core.Column}, Children: children}
}

// tileLinkButton 是住处 / 工作行右侧的建筑名按钮：点了选中那一格。
func tileLinkButton(label string, onPress func()) core.Node {
	// :focus-visible #3b82f6 + 4px 圆角（TS button.home_villager-link）
	s := core.Style{PointerEvents: core.PointerEventsOn}
	s.FocusVisible = &core.Style{OutlineWidth: 2, OutlineColor: core.RGB(tokens.FocusBlue), CornerRadius: 4}
	return core.View{
		TestID:   "hud-tile-link",
		Style:    s,
		OnPress:  func(core.PressEvent) { onPress() },
		Children: []core.Node{core.Text{Content: label, Style: tileLinkText()}},
	}
}

// tileGuestsBlock 是门外客人块：名单 + 剩时提示 + 都收下 / 都请回。
func tileGuestsBlock(t i18n.Strings, d *TileCardData, a TileCardActions) core.Node {
	people := []core.Node{}
	for _, guest := range d.Guests.People {
		people = append(people, core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8},
			Children: []core.Node{
				core.Text{Content: guest.Name, Style: tileValueText()},
				core.Text{Content: t.Traits.Name[guest.Trait], Style: tileBlurbText()},
			},
		})
	}
	return core.View{
		Style: core.Style{
			Direction:   core.Column,
			Gap:         tilePeopleGap,
			Margin:      core.Edges{Top: tileRowGap},
			Padding:     core.Edges{Top: tileRowGap},
			Borders:     core.Edges{Top: 1},
			BorderColor: core.RGB(tokens.SepLine),
		},
		Children: append(append([]core.Node{core.Text{Content: t.Guests.Title, Style: tileKeyText()}}, people...),
			core.Text{Content: d.Guests.Note, Style: tileBlurbText()},
			core.View{
				Style:    core.Style{Direction: core.Row, Gap: 8},
				Children: []core.Node{tileGuestButton(t.Guests.Accept, true, a), tileGuestButton(t.Guests.Reject, false, a)},
			}),
	}
}

// tileGuestButton 是答复钮：收下是深底白字（TS .home_tile-guest-btn-accept）。
func tileGuestButton(label string, accept bool, a TileCardActions) core.Node {
	return core.View{
		TestID: "hud-tile-guest-" + label,
		Style: func() core.Style {
			s := tileActionButtonStyle(false)
			s.FlexGrow = 1
			if accept {
				s.Background = core.RGB(0x3f3f46)
			}
			return s
		}(),
		OnPress: func(core.PressEvent) {
			if accept {
				a.SettleGuests("accept")
			} else {
				a.SettleGuests("reject")
			}
		},
		Children: []core.Node{core.Text{Content: label, Style: func() core.Style {
			if accept {
				return tileOnDarkText()
			}
			return tileValueText()
		}()}},
	}
}

// tileRow 是「键左值右」一行（.home_tile-row：上边线 + 顶距 8）。
func tileRow(key string, value core.Node) core.Node {
	return core.View{
		Style: core.Style{
			Direction:      core.Row,
			JustifyContent: core.JustifySpaceBetween,
			AlignItems:     core.AlignBaseline,
			Gap:            16,
			Margin:         core.Edges{Top: tileRowGap},
			Padding:        core.Edges{Top: tileRowGap},
			Borders:        core.Edges{Top: 1},
			BorderColor:    core.RGB(tokens.SepLine),
		},
		Children: []core.Node{core.Text{Content: key, Style: tileKeyText()}, value},
	}
}

// tileCropBar 是田 / 幼林的生长进度条（.home_tile-cropbar + -cropfill，宽度按百分比）。
func tileCropBar(progress float64) core.Node {
	return core.View{
		Style: core.Style{
			Height:       core.Pt(6),
			Margin:       core.Edges{Top: tileRowGap},
			CornerRadius: 3,
			Background:   core.RGB(0xe8e8e8),
		},
		Children: []core.Node{core.View{
			Style: core.Style{
				Height:       core.Pt(6),
				Width:        core.Pct(float32(jsRoundLocal(progress * 100))),
				CornerRadius: 3,
				Background:   core.RGB(0x7fae50),
				// 长度生长过渡（TS .home_tile-cropfill transition: width .2s linear）：
				// 宽度即盒框变化 = TransitionLayout。
				Transition: core.Transition{Duration: 200 * time.Millisecond, Easing: core.Linear, Properties: core.TransitionLayout},
			},
		}},
	}
}

// exhaustedText 是木 / 石采空的红字提示（只有采集库存带 exhausted）。
func exhaustedText(t i18n.Strings, inventory *game.InventoryView) string {
	if inventory == nil || inventory.Exhausted == nil || !*inventory.Exhausted {
		return ""
	}
	if inventory.Resource == "wood" || inventory.Resource == "stone" {
		return t.Harvest.NoResource[inventory.Resource]
	}
	return ""
}

// tileNum 是 JS String(number) 的读数（库存读值的裸数字，≤1000 是整数）。
func tileNum(v float64) string {
	return strconv.FormatFloat(v, 'f', -1, 64)
}

// jsRoundLocal 是 JS Math.round（.5 进一）。
func jsRoundLocal(v float64) float64 {
	if v < 0 {
		return float64(int(v - 0.5))
	}
	return float64(int(v + 0.5))
}

// —— 样式（.home_tile 一族；数值照抄 app.css，钉在 style_test）——

const (
	tileRowGap    = 8 // .home_tile-row margin/padding-top
	tilePeopleGap = 7 // .home_tile-people gap
)

// tileCardStyle 是卡片底（.home_tile：右下角 16、min-width 220、9×14 内距）。
func tileCardStyle() core.Style {
	s := barPanel()
	s.Position = core.Absolute
	s.Right = core.Pt(16)
	s.Bottom = core.Pt(16)
	s.MinWidth = core.Pt(220)
	s.Padding = core.Symmetric(9, 14)
	s.Direction = core.Column
	return s
}

// tileTitleText 是标题行（15px/500 #333，tabular）。
func tileTitleText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightMedium, core.RGB(tokens.TextBody))
	s.FontVariant = core.FontTabularNums
	return s
}

// tileCoordText 是坐标数值（19px/600）。
func tileCoordText() core.Style {
	return tokens.TextStyle(tokens.SizeCard, tokens.WeightSemiBold, core.RGB(tokens.TextBody))
}

// tileKeyText 是键名（#8a8a8a，字典里无此 token，照抄 CSS）。
func tileKeyText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0x8a8a8a))
}

// tileValueText 是读数（#333，tabular）。
func tileValueText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextBody))
	s.FontVariant = core.FontTabularNums
	return s
}

// tileWarningText 是异常读数（深红 600）。
func tileWarningText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(0xb91c1c))
	s.FontVariant = core.FontTabularNums
	return s
}

// tileFrozenText 是冻结提示（.home_tile-frozen 淡蓝）。
func tileFrozenText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0x8ab4cc))
}

// tileBlurbText 是轻一档小字（.home_villager-blurb #71717a）。
func tileBlurbText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0x71717a))
}

// tilePersonNameText 是名片名字（19px/600）。
func tilePersonNameText() core.Style {
	return tokens.TextStyle(tokens.SizeCard, tokens.WeightSemiBold, core.RGB(tokens.TextBody))
}

// tileLinkText 是住处 / 工作的可点建筑名（#333）。
func tileLinkText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextBody))
}

// tileOnDarkText 是深底按钮白字（客人「都收下」）。
func tileOnDarkText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0xffffff))
}

// tileUpgradeNeedText 是升级缺项提示（#c2410c，居中；TS margin: 6px 0 0）。
func tileUpgradeNeedText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(0xc2410c))
	s.TextAlign = core.TextAlignCenter
	s.Margin = core.Edges{Top: 6}
	return s
}

// tileActionButtonStyle 是暂停 / 升级 / 客人钮（.home_tile-pause/.home_tile-upgrade：
// 整宽（列内横轴拉伸）+ 上距 10 + 6×12 内距 + 8 圆角 + #f4f4f5 底）。
func tileActionButtonStyle(disabled bool) core.Style {
	s := core.Style{
		Margin:         core.Edges{Top: 10},
		Padding:        core.Symmetric(6, 12),
		BorderWidth:    1,
		BorderColor:    core.RGB(tokens.Border),
		CornerRadius:   8,
		Background:     core.RGB(0xf4f4f5),
		Direction:      core.Row,
		AlignItems:     core.AlignCenter,
		JustifyContent: core.JustifyCenter,
		PointerEvents:  core.PointerEventsOn,
	}
	if disabled {
		s.UserSelect = core.UserSelectNone
	}
	return s
}
