package home

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// 资源栏（TS pages/home/ResourceBar）：第一行木头/石头/食物/鱼，AGE II 后第二行
// 木板/熏鱼/金币；每段 图标 + 数值 + 趋势符号。数字是仓储合计，趋势由世界
// 整点采样结算（sim.ResourceTrends），这里只读 view 快照。

// ResBarData 是资源栏的数据面（TS ResourceBarProps）。
type ResBarData struct {
	Stock  sim.ResourceStock
	Trends sim.TrendStates
	Age    int
}

// resBarStyle 是资源栏卡片（.home_res：列排 + 10 14 内距 + 段间距 6）。
func resBarStyle() core.Style {
	s := barPanel()
	s.Direction = core.Column
	s.Gap = resRowGap
	s.Padding = core.Symmetric(resPadY, barPadX)
	return s
}

// resCell 是一段资源（图标 + 定宽数值 + 趋势符号）。
func resCell(kind string, d ResBarData) core.Node {
	trend := d.Trends.At(kind)
	trendIcon := func() core.Node {
		switch trend {
		case "up":
			return icons.Icon("TrendUp", 14)
		case "down":
			return icons.Icon("TrendDown", 14)
		}
		return icons.Icon("TrendFlat", 14)
	}
	label := func() string {
		t := i18n.T()
		value := sim.FormatResource(d.Stock.At(kind))
		return t.ItemAria(t.Resources.Name[kind], value, t.Resources.Trend[trend])
	}
	return core.View{
		LabelFunc: label,
		Tooltip:   core.Text{ContentFunc: func() string { return i18n.T().Resources.Name[kind] }},
		Style:     core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: resGap},
		Children: []core.Node{
			core.Icon{
				SVG:   icons.ResourceSVG(kind),
				Style: core.Style{Width: core.Pt(20), Height: core.Pt(20)},
			},
			core.Text{
				ContentFunc: func() string { return sim.FormatResource(d.Stock.At(kind)) },
				Style: func() core.Style {
					s := tabularText()
					s.LineHeightMultiple = 1 // .home_res-value line-height:1（数字行高，窄窗高度对齐 TS）
					s.MinWidth = core.Pt(resValueMinW)
					s.TextAlign = core.TextAlignRight
					return s
				}(),
			},
			core.View{
				Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Color: core.RGB(tokens.TextFaint)},
				Children: []core.Node{trendIcon()},
			},
		},
	}
}

// resRow 是一行资源：段间一条竖线（TS ResourceCells）。
func resRow(kinds []string, d ResBarData) core.Node {
	children := []core.Node{}
	for i, kind := range kinds {
		if i > 0 {
			children = append(children, sepNode(sepMarginX))
		}
		children = append(children, resCell(kind, d))
	}
	return core.View{Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter}, Children: children}
}

// ResourceBar 是时间栏下面的资源栏（TS ResourceBar）。
func ResourceBar(d ResBarData) core.Node {
	rows := []core.Node{}
	for _, kinds := range sim.ResourceRowsOf(d.Age) {
		rows = append(rows, resRow(kinds, d))
	}
	return core.View{
		TestID:   "hud-res",
		Label:    i18n.T().Resources.Label, // TS aria-label={strings.resources.label}
		Style:    resBarStyle(),
		Children: rows,
	}
}
