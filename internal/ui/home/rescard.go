package home

// rescard.go（P9.4）：顶部居中 HUD 的资源 card（TS pages/home/ResourceCard）——
// 左栏资源行（AGE I/II 一行 3 个），右栏固定金币。AGE III 多一行默认折叠，右栏「更多」展开。

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
)

// ResCardData 是资源卡的数据面（TS ResourceCardProps）。
type ResCardData struct {
	Stock  sim.ResourceStock
	Trends sim.TrendStates
	Age    int
}

// ResCard 分栏资源卡（.home_hub-card .home_rescard）：主区 rows + 侧栏 coin/更多。
func ResCard(cx *core.Scope, data ResCardData) core.Node {
	_ = i18n.T()
	open := core.NewSignal(cx, false)
	rows_, extra := sim.ResourceCardRowsOf(data.Age)
	cell := func(kind string) core.Node {
		// TS 资源项裸行（无边框）：cardRowStyle 的 barPanel 带面板底——裸 Row
		cellStyle := core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 6}
		return core.View{Style: cellStyle, Children: []core.Node{
			core.Icon{SVG: icons.ResourceSVG(kind), Style: core.Style{Width: core.Pt(20), Height: core.Pt(20)}},
			core.Text{Content: sim.FormatResource(data.Stock.At(kind)), Style: cardValueStyle()},
			trendIcon(data.Trends.At(kind)),
		}}
	}
	cells := func(kinds []string) core.Node {
		var parts []core.Node
		for i, kind := range kinds {
			if i > 0 {
				parts = append(parts, cardSep())
			}
			parts = append(parts, cell(kind))
		}
		return core.View{Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: 6}, Children: parts}
	}
	var rows []core.Node
	for i, kinds := range rows_ {
		if i > 0 {
			rows = append(rows, cardSep())
		}
		rows = append(rows, cells(kinds))
	}
	main := core.View{Style: core.Style{Direction: core.Column, JustifyContent: core.JustifyCenter, Gap: 6}, Children: rows}
	sideKids := []core.Node{cell("coin")}
	if len(extra) > 0 {
		sideKids = append(sideKids, cardSep(), core.Dynamic(func(*core.Scope) core.Node {
			o := open.Get()
			label := "更多" // TODO(9.5 strings)：i18n 条目收口
			if o {
				label = "收起"
			}
			return core.Text{Content: label, Style: cardMutedStyle(), OnPress: func(core.PressEvent) { open.Set(!o) }}
		}))
	}
	side := core.View{Style: core.Style{Direction: core.Column, AlignItems: core.AlignStart, JustifyContent: core.JustifyCenter, Gap: 6, Padding: core.Edges{Left: 10}}, Children: sideKids}
	rootStyle := cardHubStyle()
	rootStyle.Direction = core.Row
	rootStyle.Wrap = core.NoWrap
	rootStyle.AlignItems = core.AlignStretch
	rootStyle.Gap = 10
	return core.View{
		Style:    rootStyle,
		TestID:   "hud-rescard",
		Children: []core.Node{main, cardSep(), side},
	}
}

// trendIcon 趋势方向（TS 资源项的「−」减号口径：up ↑ / down ↓ / flat −）。
func trendIcon(trend string) core.Node {
	mark := "−"
	if trend == "up" {
		mark = "↑"
	} else if trend == "down" {
		mark = "↓"
	}
	return core.Text{Content: mark, Style: cardMutedStyle()}
}
