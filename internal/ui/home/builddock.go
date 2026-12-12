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
// 挂长命 scope（重建不丢，nsgo 资源生命周期坑）。弹层走 flex 列上叠（列内
// [弹层, 行]、底对齐：行不动、弹层往上长）——TS 用 absolute bottom:100%+6；
// 三坞并排（5.4-3/4）时弹层宽度会影响邻坞布局，届时把弹层改屏幕定位。
//
// 有意偏差：锤子抡动 / 卡片过渡等 CSS 动画归 5.7（与 logo 浮动同批；NSGo
// KeyframeAnimation 只有四个预设，抡动是「转角来回」无预设可配）；
// Esc 取消是 5.6 输入映射的活，提示文案先按 TS 原文挂。
//
// 未接线（本阶段只落建造区）：buildprogress.go 的进度环挂在 5.8 头顶标记层、
// cropselect.go 的作物下拉挂进 5.4-2 地块卡——两件先就位，暂无人引用。
//
// 重建口径：整坞包一棵 core.Dynamic，fn 里读 openDock / tab / i18n.T()——
// 开合与切页只重建这一小棵，不牵整棵 HUD（P5.3 快慢信号分家同款）。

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

// buildTabs 是分页顺序（TS TABS）：business 页 AGE II 才有。
func buildTabs(age int) []string {
	tabs := []string{"gathering", "home"}
	if age >= 2 {
		tabs = append(tabs, "business")
	}
	return tabs
}

// BuildDock 建底部居中的建造区。dock 是坞状态信号（营地 / AGE / 放置）、
// openDock 是开合状态（「build」/空串）、tab 是分页状态（初值 gathering）。
func BuildDock(dock *core.Signal[DockState], openDock, tab *core.Signal[string], a BuildDockActions) core.Node {
	return core.Dynamic(func(*core.Scope) core.Node {
		t := i18n.T() // 订阅语言切换（fn 里读过才重建）
		d := dock.Get()
		open := openDock.Get() == "build"
		current := tab.Get()

		var popups []core.Node
		if d.Placing != "" {
			popups = append(popups, buildHint(t))
		}
		if d.CampBuilt && open {
			popups = append(popups, buildMenu(t, d, current, tab, a))
		}
		var body core.Node
		if !d.CampBuilt {
			body = buildCard(t, d, a)
		} else {
			// AGE II 起商队钮（TradeDock）在右侧共边联排：本行右端方角
			body = buildToolbarRow(t, d, open, d.Age >= 2, a)
		}
		return core.View{
			TestID: "hud-builddock",
			Style: core.Style{
				Direction:     core.Column,
				AlignItems:    core.AlignCenter,
				Gap:           buildPopupGap,
				PointerEvents: core.PointerEventsNone,
			},
			Children: append(popups, body),
		}
	})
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
	return core.View{
		TestID: "hud-build-card",
		Style:  buildCardStyle(d.Placing == "base-camp"),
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

// buildToolbarRow 建好营地后的 Build 钮一行（放置中右侧接 Cancel；
// joinRight = 右邻还有坞钮（商队钮），右端方角共边）。
func buildToolbarRow(t i18n.Strings, d DockState, open, joinRight bool, a BuildDockActions) core.Node {
	build := core.View{
		TestID: "hud-build-menu-toggle",
		Style:  buildToolbarStyle(open),
		OnPress: func(core.PressEvent) {
			a.Menu(!open)
		},
		Children: []core.Node{
			icons.Icon("Hammer", 16),
			core.Text{Content: t.Build.Label, Style: buildLabel(buildOnDark(open, tokens.TextStrong))},
		},
	}
	if d.Placing == "" {
		// Town 在左共边（split 恒成立）：Build 是中段方角；末段（没 Trade 时）圆右角
		build.Style.Margin = core.Edges{Left: -1}
		build.Style.CornerRadii = core.Corners{}
		if !joinRight {
			build.Style.CornerRadii = core.Corners{TopRight: tokens.Radius12, BottomRight: tokens.Radius12}
		}
		return core.View{
			TestID:   "hud-build-row",
			Style:    core.Style{Direction: core.Row, PointerEvents: core.PointerEventsNone},
			Children: []core.Node{build},
		}
	}
	// 联排（TS .home_bottom-split）：Build / Cancel 都是中段方角共边，
	// 末段（没 Trade 时 Cancel）圆右角
	build.Style.CornerRadii = core.Corners{}
	build.Style.Margin = core.Edges{Left: -1}
	cancel := core.View{
		TestID: "hud-build-cancel",
		Style: func() core.Style {
			s := buildToolbarStyle(false)
			s.CornerRadii = core.Corners{TopRight: tokens.Radius12, BottomRight: tokens.Radius12}
			if joinRight {
				s.CornerRadii = core.Corners{}
			}
			s.Margin = core.Edges{Left: -1} // 共边（TS margin-left: -1px）
			return s
		}(),
		OnPress: func(core.PressEvent) {
			a.Cancel()
		},
		Children: []core.Node{
			icons.Icon("X", 16),
			core.Text{Content: t.Build.CancelTab, Style: buildLabel(core.RGB(tokens.TextStrong))},
		},
	}
	return core.View{
		TestID:   "hud-build-row",
		Style:    core.Style{Direction: core.Row, PointerEvents: core.PointerEventsNone},
		Children: []core.Node{build, cancel},
	}
}

// buildMenu 建造选择框（.home_build-menu：小画排 + 分页条）。
func buildMenu(t i18n.Strings, d DockState, current string, tab *core.Signal[string], a BuildDockActions) core.Node {
	items := []core.Node{}
	for index, id := range sim.BuildMenu[current] {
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
	for _, id := range buildTabs(d.Age) {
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
	return s
}

// buildReadText 是读数数字（15px/600 表格数字/.home_build-people/-cost）。
func buildReadText() core.Style {
	s := tabularText()
	s.Color = core.RGB(tokens.TextMuted)
	return s
}
