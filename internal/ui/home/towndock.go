package home

// towndock.go：底部的城镇坞（TS TownDock 403 行，5.4-4）。
//
// 营地一建成就有（Build 左侧），点开是小镇管理面板——两块：只吃勾选的口粮
// （至少留一种）+ 每天的消耗预估；AGE II 起多熏鱼行、折算说明与节庆块。
// 与 Build 菜单、Trade Dock 互斥（openDock 单值信号）。
//
// 面板布局照 TS：CSS 网格两列（head 通栏 / 口粮左·消耗右 / 人口左·仓储+节庆右），
// 右列左边线分隔。住处 / 仓储行可点 → 选中那格 + 镜头飞过去 + 收面板（focusStore）。
//
// 有意偏差：Esc 收面板归 5.6 输入映射（与 Trade Dock 同）。

import (
	"fmt"
	"math"
	"slices"
	"sort"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/sim/world"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// TownDockState 是城镇坞的读数（TS TownDockProps 的数据半边）。
type TownDockState struct {
	Choices  []string // 勾选的口粮（至少一种）
	Stock    sim.ResourceStock
	Town     world.TownView
	Festival world.FestivalView
	Omen     world.OmenView
	People   int
	Homes    []world.HomeOccupancy
	Stores   []world.StoreView
}

// Equal 判城镇坞读数是否相同（去抖用）。标量走 ==、切片走 slices.Equal；
// HomeOccupancy.Serial 与 FestivalView.Result 是指针，按值比。
func (s *TownDockState) Equal(o *TownDockState) bool {
	if s == nil || o == nil {
		return s == o
	}
	// TownView 与 OmenView 全标量，可直接比；FestivalView 带 *string 要逐字段。
	if s.Stock != o.Stock || s.Town != o.Town || s.People != o.People || s.Omen != o.Omen || s.Festival.Cost != o.Festival.Cost {
		return false
	}
	if s.Festival.ID != o.Festival.ID || s.Festival.At != o.Festival.At ||
		s.Festival.Confirmed != o.Festival.Confirmed || s.Festival.Open != o.Festival.Open ||
		s.Festival.Holding != o.Festival.Holding {
		return false
	}
	if (s.Festival.Result == nil) != (o.Festival.Result == nil) {
		return false
	}
	if s.Festival.Result != nil && *s.Festival.Result != *o.Festival.Result {
		return false
	}
	if !slices.Equal(s.Choices, o.Choices) { // []string
		return false
	}
	if !slices.Equal(s.Stores, o.Stores) { // StoreView 全标量
		return false
	}
	if len(s.Homes) != len(o.Homes) {
		return false
	}
	for i := range s.Homes {
		a, b := s.Homes[i], o.Homes[i]
		if a.Coord != b.Coord || a.Building != b.Building ||
			a.Residents != b.Residents || a.Capacity != b.Capacity {
			return false
		}
		if (a.Serial == nil) != (b.Serial == nil) {
			return false
		}
		if a.Serial != nil && *a.Serial != *b.Serial {
			return false
		}
	}
	return true
}

// TownDockActions 是城镇坞回调（TS TownDockProps 的 on*）。
type TownDockActions struct {
	Open            func(open bool)
	Center          func(coord sim.TileCoord) // 点住处 / 仓储行：选中 + 飞镜头 + 收面板
	ToggleMeal      func(kind string)         // 开 / 关一种口粮
	ConfirmFestival func()                    // 确认今年的节
}

// TownDock 建城镇坞按钮（弹层走 Hud.dockPopups，见那边头注）。
// campBuilt 时出现（TS Show when campBuilt）；AGE II 的行目按 dockState.Age 走。
// townButton 是「小镇」钮（.home_build-toolbar）：开合小镇面板。联排位置样式
// 由 dockStrip 的 stripEdge 给（首钮圆左角、其余中段方角）。
func townButton(t i18n.Strings, open bool, edge core.Style, a TownDockActions) core.Node {
	return core.View{
		TestID:  "hud-town-toggle",
		Style:   stripStyle(open, edge),
		OnPress: func(core.PressEvent) { a.Open(!open) },
		Children: []core.Node{
			icons.Icon("Tent", 16),
			core.Text{Content: t.Town.Title, Style: buildLabel(buildOnDark(open, tokens.TextStrong))},
		},
	}
}

// townMenu 是面板（.home_town-menu 560px 两列网格）。
func townMenu(t i18n.Strings, s *TownDockState, age int, a TownDockActions) core.Node {
	return core.View{
		TestID: "hud-town-menu",
		Style: func() core.Style {
			st := buildPanel(0.94)
			st.Display = core.DisplayGrid
			st.GridTemplateColumns = core.GridTracks("1fr 1fr")
			st.RowGap = 12
			st.Width = core.Pt(560)
			st.Padding = core.Symmetric(14, 14)
			st.Shadows = tokens.ShadowModal // .home_town-menu 与两坞菜单共用块
			return st
		}(),
		Children: []core.Node{
			townHead(t),
			townColumn(townColLeft(), []core.Node{
				townFoodBlock(t, s, age, a),
				townPeopleBlock(t, s, a),
			}),
			townColumn(townColRight(), []core.Node{
				townConsumptionBlock(t, s),
				townStoreStack(t, s, age, a),
			}),
		},
	}
}

// townHead 是面板标题行（通栏）。
func townHead(t i18n.Strings) core.Node {
	return core.View{
		Style: core.Style{
			Direction:      core.Row,
			AlignItems:     core.AlignBaseline,
			JustifyContent: core.JustifySpaceBetween,
			GridColumn:     core.GridLines{Start: core.GridSpan(2)},
		},
		Children: []core.Node{core.Text{Content: t.Town.Title, Style: tradeHeadText()}},
	}
}

// townColumn 是左 / 右列（col-left 16 右内距；col-right 16 左内距 + 左边线）。
func townColumn(style core.Style, children []core.Node) core.Node {
	style.Direction = core.Column
	style.Gap = 6
	return core.View{Style: style, Children: children}
}

// townColLeft 是左列样式（.home_town-col-left）。
func townColLeft() core.Style {
	return core.Style{Padding: core.Edges{Right: 16}}
}

// townColRight 是右列样式（.home_town-col-right：左 16 内距 + 1px 左边线）。
func townColRight() core.Style {
	return core.Style{
		Padding:     core.Edges{Left: 16},
		Borders:     core.Edges{Left: 1}, // 只左边线
		BorderColor: core.RGB(tokens.BorderSoft),
	}
}

// townFoodBlock 是口粮勾选块（.home_town-section col-left：行 + 说明）。
func townFoodBlock(t i18n.Strings, s *TownDockState, age int, a TownDockActions) core.Node {
	rows := []core.Node{}
	for _, kind := range sim.MealKinds {
		// AGE I 只有食物 / 鱼（熏鱼行 AGE II 才列）
		if kind == "smoked-fish" && age < 2 {
			continue
		}
		kind := kind
		on := townMealOn(s.Choices, kind)
		locked := on && townMealCount(s.Choices, age) == 1
		rows = append(rows, townFoodRow(t, s.Stock, kind, on, locked, func() {
			if !locked {
				a.ToggleMeal(kind)
			}
		}))
	}
	children := []core.Node{
		core.Text{Content: t.Town.Food.Label, Style: townLabelText()},
		core.View{Style: core.Style{Direction: core.Column, Gap: 2}, Children: rows},
		core.Text{Content: t.Town.Food.Hint, Style: townHintText()},
	}
	if age >= 2 {
		children = append(children, core.Text{
			Content: fmt.Sprintf(t.Town.Food.ValueFmt, sim.SmokedFishMealValue),
			Style:   townValueText(),
		})
	}
	return core.View{Style: core.Style{Direction: core.Column, Gap: 6}, Children: children}
}

// townFoodRow 是一种口粮的勾选行（图标 / 名 / 库存 / 勾选框）。
func townFoodRow(t i18n.Strings, stock sim.ResourceStock, kind string, on, locked bool, onToggle func()) core.Node {
	boxStyle := core.Style{
		Width:          core.Pt(18),
		Height:         core.Pt(18),
		BorderWidth:    1,
		BorderColor:    core.RGB(tokens.Border),
		CornerRadius:   5,
		Background:     core.RGB(0xffffff),
		Direction:      core.Row,
		AlignItems:     core.AlignCenter,
		JustifyContent: core.JustifyCenter,
	}
	boxKids := []core.Node{}
	if on {
		boxStyle.BorderColor = core.RGB(0x3f3f46)
		boxStyle.Background = core.RGB(0x3f3f46)
		boxStyle.Color = core.RGB(0xffffff) // 勾是白的（.home_town-food-box color:#fff）
		boxKids = []core.Node{icons.Icon("Check", 14)}
	}
	label := ""
	if locked {
		label = fmt.Sprintf("%s — %s", t.Resources.Name[kind], t.Town.Food.AtLeastOne)
	}
	nameStyle := townFoodNameText()
	if locked {
		nameStyle.Color = core.RGB(tokens.TextFaint) // 锁着灰一档（至少留一种）
	}
	return core.View{
		Style: core.Style{
			Direction:     core.Row,
			AlignItems:    core.AlignCenter,
			Gap:           8,
			Height:        core.Pt(32),
			Margin:        core.Symmetric(0, -8),
			Padding:       core.Symmetric(0, 8),
			BorderWidth:   1,
			BorderColor:   core.RGBA(0xffffff, 0),
			CornerRadius:  8,
			PointerEvents: core.PointerEventsOn,
		},
		Label:   label,
		OnPress: func(core.PressEvent) { onToggle() },
		Children: []core.Node{
			resIcon16(kind),
			core.Text{Content: t.Resources.Name[kind], Style: nameStyle},
			core.Text{Content: sim.FormatResource(stock.At(kind)), Style: tradeStockText()},
			core.View{Style: boxStyle, Children: boxKids},
		},
	}
}

// townConsumptionBlock 是消耗预估表（head + 三行两列 + 年景小字）。
func townConsumptionBlock(t i18n.Strings, s *TownDockState) core.Node {
	winterHead := core.View{
		Style:    core.Style{Direction: core.Column, AlignItems: core.AlignCenter, Gap: 1},
		Children: []core.Node{core.Text{Content: fmt.Sprintf(t.Town.Consumption.WinterFmt, s.Town.WinterDays), Style: townHeadColText()}},
	}
	if s.Omen.Season == "winter" {
		winterHead.Children = append(winterHead.Children, core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 4},
			Children: []core.Node{
				core.SVGView{SVG: icons.OmenSVG(s.Omen.ID), Style: core.Style{Width: core.Pt(14), Height: core.Pt(14)}},
				core.Text{Content: t.Omen.Name[s.Omen.ID], Style: townColOmenText()},
			},
		})
	}
	rows := []core.Node{core.View{
		Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8},
		Children: []core.Node{
			core.Text{Content: t.Town.Consumption.Label, Style: townHeadColText()},
			core.View{Style: core.Style{FlexGrow: 1}},
			core.View{Style: core.Style{Width: core.Pt(64), Direction: core.Row, JustifyContent: core.JustifyCenter},
				Children: []core.Node{core.Text{Content: t.Town.Consumption.Day, Style: townHeadColText()}}},
			core.View{Style: core.Style{Width: core.Pt(104), Direction: core.Row, JustifyContent: core.JustifyCenter},
				Children: []core.Node{winterHead}},
		},
	}}
	for _, row := range []string{"food", "wood", "stone"} {
		daily, winter := s.Town.Daily, s.Town.Winter
		dailyV, winterV := daily.Wood, winter.Wood
		switch row {
		case "food":
			dailyV, winterV = daily.Meals, winter.Meals
		case "stone":
			dailyV, winterV = daily.Stone, winter.Stone
		}
		rows = append(rows, core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8, Color: core.RGB(tokens.TextStrong)},
			Children: []core.Node{
				core.View{
					Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8, MinWidth: core.Pt(0)},
					Children: []core.Node{resIcon16(row), core.Text{Content: t.Town.Consumption.Row[row], Style: townValueDarkText()}},
				},
				core.View{Style: core.Style{FlexGrow: 1}},
				core.View{Style: core.Style{Width: core.Pt(64), Direction: core.Row, JustifyContent: core.JustifyCenter},
					Children: []core.Node{core.Text{Content: sim.FormatResource(dailyV), Style: townNumText()}}},
				core.View{Style: core.Style{Width: core.Pt(104), Direction: core.Row, JustifyContent: core.JustifyCenter},
					Children: []core.Node{core.Text{Content: sim.FormatResource(winterV), Style: townNumText()}}},
			},
		})
	}
	// 年景小字（胶囊）：生效中换琥珀底（.home_town-omen-active）
	active := ""
	if s.Omen.Active {
		active = t.Omen.TownLineActive
	}
	omen := core.View{
		Style: func() core.Style {
			st := core.Style{
				Direction:    core.Row,
				AlignItems:   core.AlignCenter,
				AlignSelf:    core.AlignCenter,
				Gap:          6,
				Padding:      core.Symmetric(4, 10),
				BorderWidth:  1,
				BorderColor:  core.RGB(tokens.BorderSoft),
				CornerRadius: 999,
				Background:   core.RGB(0xf4f4f5),
			}
			if s.Omen.Active {
				st.BorderColor = core.RGB(0xd97706)
				st.Background = core.RGB(0xfef3c7)
			}
			return st
		}(),
		Children: []core.Node{
			core.SVGView{SVG: icons.OmenSVG(s.Omen.ID), Style: core.Style{Width: core.Pt(16), Height: core.Pt(16)}},
			core.Text{
				Content: fmt.Sprintf(t.Omen.TownLineFmt, t.Omen.Name[s.Omen.ID], t.Season.Name[s.Omen.Season], active),
				Style:   townOmenText(s.Omen.Active),
			},
		},
	}
	return core.View{
		Style:    core.Style{Direction: core.Column, Gap: 6},
		Children: append([]core.Node{core.View{Style: core.Style{Direction: core.Column, Gap: 2}, Children: rows}}, omen),
	}
}

// townStoreStack 是右列下半：仓储块 + 节庆块（AGE II）。
func townStoreStack(t i18n.Strings, s *TownDockState, age int, a TownDockActions) core.Node {
	blocks := []core.Node{townStoresBlock(t, s, a)}
	if age >= 2 {
		blocks = append(blocks, townFestivalBlock(t, s, a))
	}
	return core.View{Style: core.Style{Direction: core.Column, Gap: 12}, Children: blocks}
}

// townPeopleBlock 是人口块（两列网格：住处行 + 合计行）。
func townPeopleBlock(t i18n.Strings, s *TownDockState, a TownDockActions) core.Node {
	// 人口块按落位序排：无编号的（大营地）在前，居所按编号（TS sortedHomes）
	homes := append([]world.HomeOccupancy(nil), s.Homes...)
	sort.SliceStable(homes, func(i, j int) bool {
		si, sj := 0, 0
		if homes[i].Serial != nil {
			si = *homes[i].Serial
		}
		if homes[j].Serial != nil {
			sj = *homes[j].Serial
		}
		if si != sj {
			return si < sj
		}
		if homes[i].Coord.Col != homes[j].Coord.Col {
			return homes[i].Coord.Col < homes[j].Coord.Col
		}
		return homes[i].Coord.Row < homes[j].Coord.Row
	})
	rows := []core.Node{}
	for _, home := range homes {
		home := home
		rows = append(rows, townPeopleRow(
			i18n.BuildingValue(t.Assets.Buildings[home.Building], home.Serial),
			fmt.Sprintf("%d / %d", home.Residents, home.Capacity),
			fmt.Sprintf(t.Town.PeopleRowFmt, i18n.BuildingValue(t.Assets.Buildings[home.Building], home.Serial), home.Residents, home.Capacity),
			townValueText(), func() { a.Center(home.Coord) }))
	}
	rows = append(rows, townSumRow(t.Town.People, fmt.Sprintf("%d", s.People),
		fmt.Sprintf(t.Town.PeopleSumFmt, s.People)))
	return core.View{
		Style: core.Style{
			Display:             core.DisplayGrid,
			GridTemplateColumns: core.GridTracks("1fr 1fr"),
			RowGap:              8,
			ColumnGap:           12,
			AlignContent:        core.AlignStart,
			Borders:             core.Edges{Top: 1}, // 只上边线
			BorderColor:         core.RGB(tokens.BorderSoft),
			Padding:             core.Edges{Top: 8},
		},
		Children: append([]core.Node{gridSpan(t.Town.People, townLabelText())}, rows...),
	}
}

// townPeopleRow 是人口 / 仓储块的一行（列式：名 + 读数；可点跳格）。
// valueStyle 是读数文字的样式（满仓换琉珀，.home_town-value-full）。
func townPeopleRow(name, value, aria string, valueStyle core.Style, onPress func()) core.Node {
	row := core.View{
		Style: core.Style{
			Direction:     core.Column,
			AlignItems:    core.AlignStart,
			Padding:       core.Symmetric(2, 4),
			CornerRadius:  4,
			PointerEvents: core.PointerEventsOn,
		},
		Label: aria,
		Children: []core.Node{
			core.Text{Content: name, Style: townNameText()},
			core.Text{Content: value, Style: valueStyle},
		},
	}
	if onPress != nil {
		row.OnPress = func(core.PressEvent) { onPress() }
	}
	return row
}

// townSumRow 是合计行（.home_town-people-row:last-child：通栏一行、名左值右）。
func townSumRow(name, value, aria string) core.Node {
	return core.View{
		Style: core.Style{
			Direction:      core.Row,
			AlignItems:     core.AlignCenter,
			JustifyContent: core.JustifySpaceBetween,
			Padding:        core.Symmetric(2, 4),
			GridColumn:     core.GridLines{Start: core.GridSpan(2)},
		},
		Label: aria,
		Children: []core.Node{
			core.Text{Content: name, Style: townNameText()},
			core.Text{Content: value, Style: townValueText()},
		},
	}
}

// gridSpan 是占满一行的块标题（.home_town-people > .home_town-label）。
func gridSpan(label string, style core.Style) core.Node {
	return core.View{
		Style:    core.Style{GridColumn: core.GridLines{Start: core.GridSpan(2)}},
		Children: []core.Node{core.Text{Content: label, Style: style}},
	}
}

// townStoresBlock 是仓储块（营地 / 仓库逐座 + 合计）。
func townStoresBlock(t i18n.Strings, s *TownDockState, a TownDockActions) core.Node {
	// 仓库带序号（登记序 = 落位序），营地不带（TS storeRows）
	warehouseIndex := func(store world.StoreView) *int {
		if store.Building != "warehouse" {
			return nil
		}
		n := 0
		for _, other := range s.Stores {
			if other.Building != "warehouse" {
				continue
			}
			n++
			if other.Coord == store.Coord {
				break
			}
		}
		return &n
	}
	rows := []core.Node{}
	total, capacity := 0.0, 0.0
	for _, store := range s.Stores {
		store := store
		total += store.Total
		capacity += store.Capacity
		name := i18n.BuildingValue(t.Assets.Buildings[store.Building], warehouseIndex(store))
		value := fmt.Sprintf("%s / %s", sim.FormatResource(store.Total), sim.FormatResource(store.Capacity))
		valueStyle := townValueText()
		if store.Total >= store.Capacity {
			valueStyle = townFullValueText() // 满仓琉珀（.home_town-value-full）
		}
		rows = append(rows, townPeopleRow(name, value,
			fmt.Sprintf(t.Town.StoresRowFmt, name, sim.FormatResource(store.Total), sim.FormatResource(store.Capacity)),
			valueStyle, func() { a.Center(store.Coord) }))
	}
	rows = append(rows, townSumRow(t.Town.StoresTotal,
		fmt.Sprintf("%s / %s", sim.FormatResource(total), sim.FormatResource(capacity)),
		fmt.Sprintf(t.Town.StoresSumFmt, sim.FormatResource(total), sim.FormatResource(capacity))))
	return core.View{
		Style: core.Style{
			Display:             core.DisplayGrid,
			GridTemplateColumns: core.GridTracks("1fr 1fr"),
			RowGap:              8,
			ColumnGap:           12,
			AlignContent:        core.AlignStart,
			Borders:             core.Edges{Top: 1}, // 只上边线
			BorderColor:         core.RGB(tokens.BorderSoft),
			Padding:             core.Edges{Top: 8},
		},
		Children: append([]core.Node{gridSpan(t.Town.Stores, townLabelText())}, rows...),
	}
}

// townFestivalBlock 是节庆块（AGE II：下一个节 + 盛办花费 + 确认 / 已确认 / 缺额）。
func townFestivalBlock(t i18n.Strings, s *TownDockState, a TownDockActions) core.Node {
	// 盛办总花费与缺额（缺 0 = 够）：视图已按人头 + 种子 + 年份算好（TS costOf/lackOf）
	food := s.Festival.Cost.Food
	fuel := s.Festival.Cost.Wood
	coins := s.Festival.Cost.Coins
	lackFood := math.Max(0, food-s.Stock.At("food"))
	lackFuel := math.Max(0, fuel-s.Stock.At("wood"))
	lackCoins := math.Max(0, coins-s.Stock.At("coin"))
	affordable := lackFood == 0 && lackFuel == 0 && lackCoins == 0
	// 「食物 ×8、木头 ×4、金币 10」这样的串（读屏用）：0 的项不列
	listText := func(food, fuel, coins float64) string {
		parts := []string{}
		if food > 0 {
			parts = append(parts, fmt.Sprintf("%s ×%g", t.Resources.Name["food"], food))
		}
		if fuel > 0 {
			parts = append(parts, fmt.Sprintf("%s ×%g", t.Resources.Name["wood"], fuel))
		}
		if coins > 0 {
			parts = append(parts, fmt.Sprintf("%s %g", t.Resources.Name["coin"], coins))
		}
		out := ""
		for i, p := range parts {
			if i > 0 {
				out += "、"
			}
			out += p
		}
		return out
	}
	chips := func(food, fuel, coins float64, short bool) core.Node {
		items := []core.Node{}
		for _, chip := range []struct {
			kind   string
			amount float64
		}{{"food", food}, {"wood", fuel}, {"coin", coins}} {
			if chip.amount <= 0 {
				continue
			}
			style := tradeNumText(false)
			if short {
				style = tileWarningText()
			}
			items = append(items, core.View{
				Style: townChipStyle(), // .home_town-chip（比订单胶囊小一码）
				Children: []core.Node{
					resIcon16(chip.kind),
					core.Text{Content: sim.FormatResource(chip.amount), Style: style},
				},
			})
		}
		return core.View{Style: core.Style{Direction: core.Row, Wrap: core.Wrap, AlignItems: core.AlignCenter, Gap: 6}, Children: items}
	}
	costRow := core.View{
		Style: core.Style{Direction: core.Row, Wrap: core.Wrap, AlignItems: core.AlignCenter, Gap: 6},
		Children: []core.Node{
			core.Text{Content: t.Festival.CostLabel, Style: townCostLabelText()},
			chips(food, fuel, coins, false),
		},
	}
	cal := sim.CalendarAt(s.Festival.At)
	children := []core.Node{
		core.View{
			Style: core.Style{Direction: core.Column, AlignItems: core.AlignStart, Gap: 2},
			Children: []core.Node{
				core.Text{Content: t.Festival.Title, Style: townLabelText()},
				core.Text{
					Content: fmt.Sprintf(t.Festival.NextFmt, t.Festival.Name[s.Festival.ID], t.Season.Name[cal.Season], cal.Day),
					Style:   townValueText(),
				},
			},
		},
		core.View{
			Label:    fmt.Sprintf(t.Festival.CostFmt, listText(food, fuel, coins)),
			Children: []core.Node{costRow},
		},
	}
	switch {
	case s.Festival.Confirmed:
		children = append(children, core.View{
			Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 6},
			Children: []core.Node{icons.Icon("Check", 15), core.Text{Content: t.Festival.Confirmed, Style: townHintText()}},
		})
	case s.Festival.Open:
		children = append(children, townConfirmButton(t, affordable, a))
		if !affordable {
			children = append(children, core.View{
				Label: fmt.Sprintf(t.Festival.ShortFmt, listText(lackFood, lackFuel, lackCoins)),
				Children: []core.Node{core.View{
					Style: core.Style{Direction: core.Row, Wrap: core.Wrap, AlignItems: core.AlignCenter, Gap: 6},
					Children: []core.Node{
						core.Text{Content: t.Festival.ShortLabel, Style: tileWarningText()},
						chips(lackFood, lackFuel, lackCoins, true),
					},
				}},
			})
		}
	}
	return core.View{
		Style: core.Style{
			Direction:   core.Column,
			Gap:         6,
			Padding:     core.Edges{Top: 8},
			Borders:     core.Edges{Top: 1}, // 只上边线（.home_town-festival）
			BorderColor: core.RGB(tokens.BorderSoft),
		},
		Children: children,
	}
}

// townConfirmButton 是「确认」钮（.home_town-festival-choice：白底整宽 32 高；
// 禁用 0.5）。
func townConfirmButton(t i18n.Strings, affordable bool, a TownDockActions) core.Node {
	return core.View{
		Style: func() core.Style {
			s := core.Style{
				Height:         core.Pt(32),
				Padding:        core.Edges{Left: 14, Right: 14},
				BorderWidth:    1,
				BorderColor:    core.RGB(tokens.BorderSoft),
				CornerRadius:   8,
				Background:     core.RGB(0xffffff),
				AlignSelf:      core.AlignStretch,
				Direction:      core.Row,
				AlignItems:     core.AlignCenter,
				JustifyContent: core.JustifyCenter,
				PointerEvents:  core.PointerEventsOn,
			}
			if !affordable {
				s.Opacity = core.Alpha(0.5) // .home_town-festival-choice:disabled
			}
			return s
		}(),
		Children: []core.Node{core.Text{Content: t.Festival.Confirm, Style: townValueDarkText()}},
		OnPress: func(core.PressEvent) {
			if affordable {
				a.ConfirmFestival()
			}
		},
	}
}

// townMealOn 是这种口粮勾没勾。
func townMealOn(choices []string, kind string) bool {
	for _, c := range choices {
		if c == kind {
			return true
		}
	}
	return false
}

// townMealCount 是面板里勾了几种（至少留一种按列出来的几种算）。
func townMealCount(choices []string, age int) int {
	n := 0
	for _, kind := range sim.MealKinds {
		if kind == "smoked-fish" && age < 2 {
			continue
		}
		if townMealOn(choices, kind) {
			n++
		}
	}
	return n
}

// —— 样式（.home_town 一族；数值照抄 app.css）——

// townLabelText 是块标题（15px #a1a1aa）。
func townLabelText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextFaint))
}

// townHintText 是说明小字（.home_town-hint 无专属规则，吃 body 文字色）。
func townHintText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextBody))
}

// townValueText 是次要读数（15px #a1a1aa）。
func townValueText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextFaint))
}

// townValueDarkText 是行名（#3f3f46）。
func townValueDarkText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextStrong))
}

// townNumText 是表格数字（tabular #3f3f46）。
func townNumText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextStrong))
	s.FontVariant = core.FontTabularNums
	return s
}

// townHeadColText 是表头（#a1a1aa 居中）。
func townHeadColText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextFaint))
	s.TextAlign = core.TextAlignCenter
	return s
}

// townColOmenText 是过冬列表头的年景名（#71717a）。
func townColOmenText() core.Style {
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextMuted))
}

// townOmenText 是年景胶囊文字（普通 #52525b / 生效中 #92400e）。
func townOmenText(active bool) core.Style {
	color := uint32(0x52525b)
	if active {
		color = 0x92400e
	}
	return tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(color))
}

// townFoodNameText 是口粮名（.home_town-food-name flex:1 左对齐）。
func townFoodNameText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextStrong))
	s.FlexGrow = 1
	s.TextAlign = core.TextAlignStart
	return s
}

// townNameText 是人口 / 仓储行的名（省略号截断）。
func townNameText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextStrong))
	s.MaxWidth = core.Pct(100)
	return s
}

// townCostLabelText 是花费行首词（min-width 2.6em #a1a1aa）。
func townCostLabelText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.TextFaint))
	s.MinWidth = core.Pt(39) // 2.6em × 15px
	return s
}

// townFullValueText 是满仓读数（.home_town-value-full #b45309 600）。
func townFullValueText() core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, core.RGB(0xb45309))
	s.FontVariant = core.FontTabularNums
	return s
}

// townChipStyle 是节庆花费胶囊（.home_town-chip：比订单胶囊小一码）。
func townChipStyle() core.Style {
	return core.Style{
		Direction:    core.Row,
		AlignItems:   core.AlignCenter,
		Gap:          4,
		Padding:      core.Symmetric(2, 8),
		BorderWidth:  1,
		BorderColor:  core.RGB(tokens.BorderSoft),
		CornerRadius: 6,
		Background:   core.RGB(0xfafafa),
	}
}
