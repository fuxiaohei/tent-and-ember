package main

// P0.5 spike 界面（§9 判据 4/5）：
//   - Baloo 2（RegisterFont）+ 中文 fallback 混排、多个字重
//   - SVG 图标（ParseSVG + DrawSVGIn，currentColor 随文字色）
//   - 原生 HUD 面板 + hover tooltip（base.Tooltip，500ms 延迟）+ modal（ui.Dialog）+ 滚动（ui.ScrollView）
//
// 测试断言走信号状态（tipOpen/dialogOpen）+ 截图，不依赖气泡选择器。

import (
	"fmt"

	"tiny-town-go/assets/fonts"

	"github.com/nsgo-dev/nsgo/base"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/ui"
)

var (
	panSVGDoc  = mustSVG(panSVG)
	woodSVGDoc = mustSVG(woodSVG)
)

// uiState 供无头测试读取界面状态。
type uiState struct {
	tipOpen    *core.Signal[bool]
	dialogOpen *core.Signal[bool]
	fontStatus *core.Signal[string]
}

var lastUI *uiState

func fill() core.Style {
	return core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)}
}

func abs(top, left, w, h core.Length) core.Style {
	return core.Style{Position: core.Absolute, Top: top, Left: left, Width: w, Height: h}
}

// icon 把 SVG 画进一个方框（currentColor = 文字色）。
func icon(svg *core.SVG, size core.Points, tint core.Color) core.Node {
	return core.Canvas{
		Draw: func(d *core.Drawing, _ core.Size) {
			d.SetFillColor(tint)
			d.DrawSVGIn(svg, 0, 0, float32(size), float32(size))
		},
		Style: core.Style{Width: core.Pt(size), Height: core.Pt(size)},
	}
}

// baloo 是 Baloo 2 文本样式（缺中文字符时回退系统 CJK 字体）。
// 行高 1（tiny-town app.css 的 line-height:1）：让文本盒紧凑，flex 行里基线/中线自然对齐。
func baloo(size core.Points, weight core.FontWeight, color core.Color) core.Style {
	return core.Style{FontFamily: "Baloo 2", FontSize: size, FontWeight: weight, Color: color, LineHeightMultiple: 1}
}

// Root 构建 UI spike 界面。
func Root(cx *core.Scope) core.Node {
	fontStatus := core.NewSignal(cx, "")
	if err := cx.RegisterFont(fonts.Baloo2); err != nil {
		fontStatus.Set(fmt.Sprintf("RegisterFont 失败：%v", err))
	} else {
		fontStatus.Set("Baloo 2 注册成功")
	}
	tipOpen := core.NewSignal(cx, false)
	dialogOpen := core.NewSignal(cx, false)
	lastUI = &uiState{tipOpen: tipOpen, dialogOpen: dialogOpen, fontStatus: fontStatus}

	panel := core.View{
		TestID: "ui-panel",
		Style:  core.Style{Position: core.Absolute, Top: core.Pt(0), Left: core.Pt(0), Width: core.Pt(330), Bottom: core.Pt(0), Background: core.RGB(0xffffff), Overflow: core.Hidden},
		Children: []core.Node{
			core.Text{TestID: "ui-title", Content: "Tent & Ember · 帐篷与篝火",
				Style: withStyle(core.Style{Position: core.Absolute, Top: core.Pt(18), Left: core.Pt(16), Width: core.Pt(300)}, baloo(22, core.FontWeightBold, core.RGB(0x1b2433)))},
			core.Text{TestID: "ui-font-status", ContentFunc: func() string { return fontStatus.Get() },
				Style: withStyle(core.Style{Position: core.Absolute, Top: core.Pt(52), Left: core.Pt(16), Width: core.Pt(300)}, baloo(12, core.FontWeightNormal, core.RGB(0x6b7280)))},
			// 资源行：SVG 图标 + 混排文本（Latin 数字走 Baloo 2，中文走 fallback）
			resourceRow(core.Pt(86), woodSVGDoc, "Wood 木头  ", "128"),
			resourceRow(core.Pt(130), woodSVGDoc, "Stone 石头  ", "64"),
			resourceRow(core.Pt(174), woodSVGDoc, "Apple 苹果  ", "27"),
			// hover tooltip（触发器带 TestID；气泡由 base.Tooltip 承载）
			core.View{
				TestID: "ui-tip-wrap",
				Style:  abs(core.Pt(230), core.Pt(16), core.Pt(298), core.Pt(44)),
				Children: []core.Node{
					base.Tooltip{
						TestID: "ui-tooltip",
						Style:  core.Style{Width: core.Pt(298), Height: core.Pt(44)},
						Open:   func() bool { return tipOpen.Get() },
						OnOpenChange: func(open bool, _ base.Reason) {
							tipOpen.Set(open)
						},
						Trigger: core.View{
							TestID: "tip-trigger",
							Style:  withStyle(fill(), core.Style{Background: core.RGB(0xeef2ff)}),
							// tiny-town 同款显式 hover 接线（平台 hint 路径并存，真实桌面另有 500ms 延迟）
							OnMouseEnter: func(core.MouseEvent) { tipOpen.Set(true) },
							OnMouseLeave: func(core.MouseEvent) { tipOpen.Set(false) },
							Children: []core.Node{
								icon(panSVGDoc, 20, core.RGB(0x4338ca)),
								core.Text{Content: "  平移工具（悬停我）",
									Style: withStyle(core.Style{Position: core.Absolute, Top: core.Pt(9), Left: core.Pt(32), Height: core.Pt(28), Width: core.Pt(240)}, baloo(14, core.FontWeightMedium, core.RGB(0x3730a3)))},
							},
						},
						Children: []core.Node{
							core.Text{TestID: "tip-bubble", Content: "悬停提示：tooltip 由平台 hover 触发（500ms 延迟）",
								Style: withStyle(core.Style{Background: core.RGB(0x1b2433), Color: core.RGB(0xffffff), FontSize: 13}, core.Style{})},
						},
					},
				},
			},
			// 打开 modal 的按钮（测试触发器 + 真实 ui.Button 各一）
			core.View{
				TestID:  "ui-open-dialog",
				OnPress: func(core.PressEvent) { dialogOpen.Set(true) },
				Style:   abs(core.Pt(292), core.Pt(16), core.Pt(298), core.Pt(40)),
				Children: []core.Node{
					ui.Button{
						Text:    "打开设置（modal）",
						OnPress: func() { dialogOpen.Set(true) },
						Style:   fill(),
					},
				},
			},
		},
	}

	scrollView := ui.ScrollView{
		TestID: "ui-scroll",
		Style:  core.Style{Position: core.Absolute, Top: core.Pt(0), Left: core.Pt(342), Right: core.Pt(0), Bottom: core.Pt(0)},
		Children: []core.Node{
			core.View{Style: core.Style{Width: core.Pt(740), Height: core.Pt(1000)}, Children: logRows()},
		},
	}

	dialog := ui.Dialog{
		Open:         func() bool { return dialogOpen.Get() },
		OnOpenChange: func(open bool, _ base.Reason) { dialogOpen.Set(open) },
		Title:        "设置 Settings",
		Description:  "modal 对话框：标题/描述/底部按钮，Esc 与背景点击可关闭。",
		Children: []core.Node{
			core.Text{TestID: "dialog-body", Content: "音乐 Music  ██████░░░░  60%\n音效 SFX  ████████░░  80%",
				Style: baloo(14, core.FontWeightNormal, core.RGB(0x374151))},
		},
		Footer: []core.Node{
			ui.Button{Text: "关闭 Close", OnPress: func() { dialogOpen.Set(false) }},
		},
	}

	return core.View{
		TestID: "ui-root",
		Style:  core.Style{FlexGrow: 1, Background: core.RGB(0xeaeaea), Overflow: core.Hidden},
		Children: []core.Node{
			panel, scrollView, dialog,
		},
	}
}

// resourceRow 是一条 HUD 资源行：图标 + 标签 + 数值。
func resourceRow(top core.Length, svg *core.SVG, label, value string) core.Node {
	return core.View{
		Style: core.Style{
			Position: core.Absolute, Top: top, Left: core.Pt(16), Width: core.Pt(298), Height: core.Pt(40),
			Direction: core.Row, AlignItems: core.AlignCenter, Gap: 8,
		},
		Children: []core.Node{
			icon(svg, 24, core.RGB(0x8a6a45)),
			core.Text{Content: label,
				Style: withStyle(core.Style{FlexGrow: 1}, baloo(15, core.FontWeightMedium, core.RGB(0x374151)))},
			core.Text{Content: value,
				Style: withStyle(core.Style{}, baloo(16, core.FontWeightBold, core.RGB(0x111827)))},
		},
	}
}

// logRows 是滚动区的内容（20 行，验证滚动）。
func logRows() []core.Node {
	var rows []core.Node
	for i := 0; i < 20; i++ {
		rows = append(rows, core.Text{
			Content: fmt.Sprintf("Day %d · 第 %d 天：村民建造了房屋，木材 -20，金币 +5", i+1, i+1),
			Style:   withStyle(core.Style{Position: core.Absolute, Top: core.Pt(core.Points(i) * 44), Left: core.Pt(16), Height: core.Pt(30), Width: core.Pt(700)}, baloo(15, core.FontWeightNormal, core.RGB(0x4b5563))),
		})
	}
	return rows
}

// withStyle 把基础样式覆盖到目标样式之上（target 优先）。
func withStyle(target, base core.Style) core.Style {
	target.FontFamily = base.FontFamily
	target.FontSize = base.FontSize
	target.FontWeight = base.FontWeight
	target.Color = base.Color
	return target
}
