package home

// hub.go（P9.4）：顶部居中 HUD 卡片区（TS .home_hub）——TimeCard/ResourceCard/PopulationCard/FpsCard
// 横排居中；窄屏规则（TS app.css 媒体查询）：≤1360 藏 FPS 卡、≤1100 藏时间卡（资源/状态/统计让位）。

import (
	"github.com/nsgo-dev/nsgo/core"
)

// HubData 是卡片区的数据面（TS HomeView 传给各卡的 props 集合）。
type HubData struct {
	Time    TimeCardData
	Res     ResCardData
	Pop     PopBarData
	FPS     FpsCardData
	ShowFps bool
}

// HubNode 顶部居中卡片区（.home_hub：绝对定位 top24 水平居中、flex gap16）。
func HubNode(cx *core.Scope, d HubData) core.Node {
	// 窄屏规则（TS 媒体查询）：≤1360 FPS 卡纯 CSS 藏（不动开关）、≤1100 时间卡藏
	width := cx.Env().Window().Width
	var cards []core.Node
	if width > 1100 {
		cards = append(cards, TimeCard(d.Time))
	}
	cards = append(cards, ResCard(cx, d.Res))
	cards = append(cards, PopulationBar(d.Pop))
	if d.ShowFps && width > 1360 {
		cards = append(cards, FpsCard(d.FPS))
	}
	return core.View{
		TestID: "hud-hub",
		Style: core.Style{
			Position:  core.Absolute,
			Top:       core.Pt(24), // TS .home_hub top:24（P9.4 边距）
			Left:      core.Pt(0),
			Right:     core.Pt(0),
			Direction: core.Row,
			// 水平居中：Row + JustifyCenter（TS left:50%/translateX(-50%) 等价）
			JustifyContent: core.JustifyCenter,
			AlignItems:     core.AlignStretch,
			Gap:            16,
			PointerEvents:  core.PointerEventsNone,
		},
		Children: cards,
	}
}
