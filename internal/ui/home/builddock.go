package home

// builddock.go：底部居中的建造区（TS BuildDock 209 行 + HomeView 的 openDock 编排）。
//
// 营地建成前是一张 Base camp 建造卡（toggle 进 / 出放置）；建成后收成 Build 钮，
// 点开是建造选择框：分页 gathering / home / business（business 要 AGE II），
// 一页几座小画（mark 48 + 名称 + 简介 + 住房 / 工位 / 成本）。
// 放置中：上方挂提示（点地图落位 · Esc 取消），Build 旁接一颗 Cancel 钮。
//
// 状态口径（TS HomeView 同款）：菜单开合 = Hud.openDock（「build」/空串，与
// Town / Trade / Chronicle 互斥，同一时刻只开一个）；分页 tab 是局部状态、
// 挂长命 scope（重建不丢，nsgo 资源生命周期坑）。弹层不在本坞列里——
// Hud.dockPopups 统一挂在按钮行上方（列内弹层会撑宽列、挤走邻坞按钮，
// 见那边头注）。
//
// 有意偏差：hover / 按压过渡去动画（实机拖尾 + 闪烁，账本 25）；
// 锤子抡动已落 core.Motion（5.7-2）；Esc 取消已在 5.6 输入映射接好。
//
// 重建口径：按钮行包一棵 core.Dynamic，fn 里读 openDock / dock / i18n.T()——
// 开合只重建这一小棵，不牵整棵 HUD（P5.3 快慢信号分家同款）。

import (
	"strconv"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// BuildDockActions 是建造区回调（TS BuildDockProps 的 on*）。
// 点选动作带「点击点的根窗口坐标」：菜单/卡片收起后那个位置就是地图上的格子，
// 用它立刻定悬停格——否则虚影要等鼠标再动一下才出来（P5.4 实机）。
type BuildDockActions struct {
	Toggle func(pageX, pageY float64)            // 建造卡：进 / 出营地放置
	Pick   func(id string, pageX, pageY float64) // 菜单里点了一座（关菜单 + 进放置）
	Menu   func(open bool)                       // 开 / 关建造菜单
	Cancel func()                                // 退出放置
}

// buildTabs 是分页顺序（TS TABS）：四页，当前 AGE+科技门下为空的页整页不显。
func buildTabs(age int, techOwned []string) []string {
	out := []string{}
	for _, id := range []string{"gathering", "food", "production", "home"} {
		if len(sim.BuildMenuTabOf(id, age, techOwned)) > 0 {
			out = append(out, id)
		}
	}
	return out
}

// dockStrip 底部坞按钮条（TS .home_bottom-split）：**整条一组、状态变了整组重画**。
// AGE×建造态定序 [小镇][建造][取消?][交易?]——首尾钮两侧圆角、中间全方角、
// 相邻 -1px 共边，位置决定角（stripEdge），不再三坞各拼各的。
// 此前 Town/Build/Trade 各是独立子树、进放置只重建 Build 段（增量拼接），
// 实机文字重影（用户抓包：多一颗取消钮就花、取消就恢复）；改整组一次成型。
// 营地建成前整条是建造卡。交易钮的锁态是高频读数（Stock/Tech 随游戏变），
// 单独小 Dynamic 自读，不卷整条重建。
func dockStrip(dock *core.Signal[DockState], openDock *core.Signal[string],
	town TownDockActions, build BuildDockActions,
	tradeState *core.Signal[*TradeDockState], tradeHint *core.Signal[string], trade TradeDockActions,
) core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		t := i18n.T() // 订阅语言切换（fn 里读过才重建）
		d := dock.Get()
		open := openDock.Get()
		if !d.CampBuilt {
			return buildCard(t, d, build)
		}
		n := 2 // 小镇 + 建造
		if d.Placing != "" {
			n++
		}
		if d.Age >= 2 {
			n++
		}
		i := 0
		edge := func() core.Style {
			e := stripEdge(i == 0, i == n-1)
			i++
			return e
		}
		parts := []core.Node{
			townButton(t, open == "town", edge(), town),
			buildButton(t, open == "build", edge(), build),
		}
		if d.Placing != "" {
			parts = append(parts, cancelButton(t, edge(), build))
		}
		if d.Age >= 2 {
			e := edge()
			parts = append(parts, core.Dynamic(func(*core.Scope) core.Node {
				return tradeButton(t, tradeState.Get(), open == "trade", e, tradeHint, trade)
			}))
		}
		return core.View{
			TestID:   "hud-build-row",
			Style:    core.Style{Direction: core.Row, AlignItems: core.AlignEnd, PointerEvents: core.PointerEventsNone},
			Children: parts,
		}
	})
}

// stripEdge 是钮在联排里的位置样式（.home_bottom-split）：首钮圆左角、末钮
// 圆右角、中间全方角；除首钮外 -1px 共边（TS margin-left: -1px）。
func stripEdge(first, last bool) core.Style {
	s := core.Style{}
	if !first {
		s.Margin = core.Edges{Left: -1}
	}
	r := core.Corners{}
	if first {
		r.TopLeft, r.BottomLeft = tokens.Radius12, tokens.Radius12
	}
	if last {
		r.TopRight, r.BottomRight = tokens.Radius12, tokens.Radius12
	}
	s.CornerRadii = r
	return s
}

// stripStyle 是钮的联排样式：面板底 + 位置角（stripEdge）。
// buildPanel 默认 CornerRadius 四角 12——联排里角由位置定，必须清全角，
// 只留 CornerRadii 分角；否则全角盖住分角、中间钮四角全圆（实机抓包）。
func stripStyle(open bool, edge core.Style) core.Style {
	s := buildToolbarStyle(open)
	s.CornerRadius = 0
	s.CornerRadii = edge.CornerRadii
	s.Margin = edge.Margin
	return s
}

// buildButton 是「建造」钮（.home_build-toolbar）：开合建造菜单（展开态深底白字）。
func buildButton(t i18n.Strings, open bool, edge core.Style, a BuildDockActions) core.Node {
	return core.View{
		TestID: "hud-build-menu-toggle",
		Style:  stripStyle(open, edge),
		OnPress: func(core.PressEvent) {
			a.Menu(!open)
		},
		Children: []core.Node{
			icons.Icon("Hammer", 16),
			core.Text{Content: t.Build.Label, Style: buildLabel(buildOnDark(open, tokens.TextStrong))},
		},
	}
}

// cancelButton 是「取消」钮（放置中接在建造钮右侧）。
func cancelButton(t i18n.Strings, edge core.Style, a BuildDockActions) core.Node {
	return core.View{
		TestID: "hud-build-cancel",
		Style:  stripStyle(false, edge),
		OnPress: func(core.PressEvent) {
			a.Cancel()
		},
		Children: []core.Node{
			icons.Icon("X", 16),
			core.Text{Content: t.Build.CancelTab, Style: buildLabel(core.RGB(tokens.TextStrong))},
		},
	}
}

// buildHint 放置提示胶囊（.home_build-hint：点地图落位 · Esc 取消）。
func buildHint(t i18n.Strings) core.Node {
	return core.View{
		TestID: "hud-build-hint",
		Style:  buildHintStyle(),
		Children: []core.Node{core.Text{
			Content: t.Build.Hint + " · " + t.Build.Cancel,
			Style:   hintTextStyle(),
		}},
	}
}

// hintTextStyle 是提示胶囊文字（mutedIconText + 定高兜底）：自适应高的文本盒
// 在实机偶发削底（P5.4 实测），给 MinHeight 保住字面——行高 1.5 已留余量，
// 这里再加一层确定性。
func hintTextStyle() core.Style {
	s := mutedIconText()
	s.MinHeight = core.Pt(hintTextMinH)
	return s
}

// buildCard 建造卡（营地建成前的 Base camp 大卡，.home_build-card）。
func buildCard(t i18n.Strings, d DockState, a BuildDockActions) core.Node {
	// TS title：放置中提示「Esc 退出」，平时「建造营地」
	title := t.Build.Start
	if d.Placing == "base-camp" {
		title = t.Build.Cancel
	}
	return core.View{
		TestID: "hud-build-card",
		Style:  buildCardStyle(d.Placing == "base-camp"),
		Label:  title,
		OnPress: func(ev core.PressEvent) {
			a.Toggle(float64(ev.PagePosition.X), float64(ev.PagePosition.Y))
		},
		Children: []core.Node{
			buildIconFrame(icons.Mark("base-camp", buildMarkSize)),
			core.Text{Content: t.Assets.Buildings["base-camp"], Style: buildNameText()},
			core.Text{Content: t.Build.Start, Style: buildMetaText()},
			buildPeopleCount(t, sim.HousingOf("base-camp")),
		},
	}
}

// buildMenu 建造选择框（.home_build-menu：小画排 + 分页条）。
func buildMenu(t i18n.Strings, d DockState, current string, tab *core.Signal[string], a BuildDockActions) core.Node {
	items := []core.Node{}
	currentItems := sim.BuildMenuTabOf(current, d.Age, d.TechOwnedList())
	if len(currentItems) == 0 {
		tabs := buildTabs(d.Age, d.TechOwnedList())
		if len(tabs) > 0 {
			current = tabs[0]
			currentItems = sim.BuildMenuTabOf(current, d.Age, d.TechOwnedList())
		}
	}
	for index, id := range currentItems {
		if index > 0 {
			items = append(items, core.View{Style: core.Style{
				Width:      core.Pt(buildDividerW),
				Margin:     core.Symmetric(buildDividerMarginY, 0),
				Background: core.RGB(buildDividerColor),
			}})
		}
		items = append(items, buildMenuItem(t, id, d.Placing == id, a))
	}
	tabs := []core.Node{}
	for _, id := range buildTabs(d.Age, d.TechOwnedList()) {
		id := id
		tabs = append(tabs, core.View{
			TestID: "hud-build-tab-" + id,
			Style: func() core.Style {
				s := buildTabStyle(current == id)
				s.FlexGrow = 1
				return s
			}(),
			OnPress: func(core.PressEvent) {
				tab.Set(id)
			},
			Children: []core.Node{core.Text{Content: t.Build.Menu.Tab[id], Style: buildLabel(buildOnDark(current == id, tokens.TextMuted))}},
		})
	}
	return core.View{
		TestID: "hud-build-menu",
		Style:  buildMenuStyle(),
		Children: []core.Node{
			core.View{
				TestID:   "hud-build-items",
				Style:    core.Style{Direction: core.Row, Gap: buildItemsGap, AlignItems: core.AlignStretch},
				Children: items,
			},
			core.View{
				TestID:   "hud-build-tabs",
				Style:    core.Style{Direction: core.Row, Gap: buildTabsGap},
				Children: tabs,
			},
		},
	}
}

// buildMenuItem 一座小画（.home_build-item：图标框 + 名 + 简介 + 读数网格）。
func buildMenuItem(t i18n.Strings, id string, pressed bool, a BuildDockActions) core.Node {
	disabled := !sim.IsPlaceable(id)
	readings := []core.Node{}
	if housing := sim.HousingOf(id); housing > 0 {
		readings = append(readings, buildPeopleCount(t, housing))
	}
	if slots := sim.JobSlotsOf(id); slots > 0 {
		readings = append(readings, buildWorkCount(t, slots))
	}
	for _, cost := range sim.BuildCostOf(id) {
		readings = append(readings, buildCostItem(t, cost))
	}
	children := append([]core.Node{
		buildIconFrame(icons.Mark(id, buildMarkSize)),
		core.Text{Content: t.Assets.Buildings[id], Style: buildNameText()},
		core.Text{Content: t.Build.Menu.Blurb[id], Style: buildBlurbText()},
	}, buildWorkers(readings)...)
	return core.View{
		TestID: "hud-build-item-" + id,
		Style:  buildItemStyle(pressed, disabled),
		OnPress: func(ev core.PressEvent) {
			if disabled {
				return
			}
			a.Menu(false)
			a.Pick(id, float64(ev.PagePosition.X), float64(ev.PagePosition.Y))
		},
		Children: children,
	}
}

// buildLabel 坞按钮 / 分页键的文字（15px/600）。颜色必须显式给：文本节点自带
// 颜色不吃容器 Color——深底忘了换白字就是黑底黑字（P5.4 实测）。
func buildLabel(color core.Color) core.Style {
	s := tokens.TextStyle(tokens.SizeBody, tokens.WeightSemiBold, color)
	s.WhiteSpace = core.WhiteSpaceNoWrap
	return s
}

// buildOnDark 深底态换白字（选中分页 / 展开的 Build 钮）。
func buildOnDark(onDark bool, normal uint32) core.Color {
	if onDark {
		return core.RGB(0xffffff)
	}
	return core.RGB(normal)
}

// buildIconFrame 72×72 图标框（.home_build-icon）。
func buildIconFrame(mark core.Node) core.Node {
	return core.View{
		Style: core.Style{
			Width:          core.Pt(buildIconBox),
			Height:         core.Pt(buildIconBox),
			Padding:        core.Symmetric(buildIconPad, buildIconPad),
			BorderWidth:    1,
			BorderColor:    core.RGB(tokens.BorderSoft),
			CornerRadius:   buildIconRadius,
			Background:     core.RGB(0xffffff),
			AlignItems:     core.AlignCenter,
			JustifyContent: core.JustifyCenter,
		},
		Children: []core.Node{mark},
	}
}

// buildPeopleCount 住房读数（.home_build-people：人图标 + 数）。
// 读屏只念数字没有意义，整块给 Label（TS build.peopleAria）。
func buildPeopleCount(t i18n.Strings, count int) core.Node {
	return core.View{
		Label: t.BuildPeopleAria(count),
		Style: core.Style{
			Direction:     core.Row,
			AlignItems:    core.AlignCenter,
			Gap:           buildPeopleGap,
			PointerEvents: core.PointerEventsNone,
		},
		Children: []core.Node{
			icons.Icon("People", 16),
			core.Text{Content: strconv.Itoa(count), Style: buildReadText()},
		},
	}
}

// buildWorkCount 工位读数（锤图标 + 数）。
func buildWorkCount(t i18n.Strings, count int) core.Node {
	return core.View{
		Label: t.BuildWorkersAria(count),
		Style: core.Style{
			Direction:     core.Row,
			AlignItems:    core.AlignCenter,
			Gap:           buildPeopleGap,
			PointerEvents: core.PointerEventsNone,
		},
		Children: []core.Node{
			icons.Icon("Work", 16),
			core.Text{Content: strconv.Itoa(count), Style: buildReadText()},
		},
	}
}

// buildCostItem 成本项（.home_build-cost：资源图标 + 数量）。
func buildCostItem(t i18n.Strings, cost sim.ResourceCost) core.Node {
	return core.View{
		Label: t.BuildCostAria(t.Resources.Name[cost.Kind], cost.Amount),
		Style: core.Style{
			Direction:     core.Row,
			AlignItems:    core.AlignCenter,
			Gap:           buildCostGap,
			PointerEvents: core.PointerEventsNone,
		},
		Children: []core.Node{
			core.Icon{SVG: icons.ResourceSVG(cost.Kind), Style: core.Style{Width: core.Pt(16), Height: core.Pt(16)}},
			core.Text{Content: strconv.FormatFloat(cost.Amount, 'f', -1, 64), Style: buildReadText()},
		},
	}
}

// buildWorkers 读数网格（.home_build-workers：每行两个，奇数最后一个独占居中）。
func buildWorkers(readings []core.Node) []core.Node {
	inner := core.View{Style: core.Style{
		Direction:  core.Column,
		Gap:        buildWorkersRowGap,
		MinHeight:  core.Pt(buildWorkersMinH),
		AlignItems: core.AlignCenter,
	}}
	for index := 0; index < len(readings); index += 2 {
		row := core.View{Style: core.Style{
			Direction:      core.Row,
			Gap:            buildWorkersColGap,
			AlignItems:     core.AlignCenter,
			JustifyContent: core.JustifyCenter,
		}}
		if index+1 < len(readings) {
			row.Children = []core.Node{readings[index], readings[index+1]}
		} else {
			row.Children = []core.Node{readings[index]}
		}
		inner.Children = append(inner.Children, row)
	}
	return []core.Node{inner}
}

// —— 文本样式（app.css .home_build-name/-meta/-item-name/-item-blurb 一族）——

// buildNameText 是建造卡标题（18px/600/.home_build-name）。
func buildNameText() core.Style {
	s := tokens.TextStyle(tokens.SizeTitle, tokens.WeightSemiBold, core.RGB(tokens.TextStrong))
	s.TextAlign = core.TextAlignCenter
	return s
}

// buildMetaText 是建造卡第二行（15px/.home_build-meta）。
func buildMetaText() core.Style {
	s := mutedIconText()
	s.TextAlign = core.TextAlignCenter
	return s
}

// buildBlurbText 是菜单小画简介（15px/.home_build-item-blurb，两行定高）。
func buildBlurbText() core.Style {
	s := mutedIconText()
	s.TextAlign = core.TextAlignCenter
	s.MinHeight = core.Pt(buildBlurbMinH)
	// mutedIconText 带 NoWrap（图标旁短标签用）；简介是 TS 默认可换行文本。
	// 且 flex 列居中子项要显式占满卡片内宽，否则 NSGo 按 max-content 量宽
	// 不折行（trade 科技卡长说明横向叠字，P8.2 #27 真窗口截图抓到）。
	s.WhiteSpace = core.WhiteSpaceNormal
	s.Width = core.Pct(100)
	return s
}

// buildReadText 是读数数字（15px/600 表格数字/.home_build-people/-cost）。
func buildReadText() core.Style {
	s := tabularText()
	s.Color = core.RGB(tokens.TextMuted)
	return s
}
