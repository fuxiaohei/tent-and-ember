package home

import (
	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/icons"
	"tiny-town-go/internal/ui/tokens"
)

// 左下角工具栏（TS pages/home/HomeToolbar）：视角控制（平移/旋转/复原/缩放读数/照片）
// + 时间控制（暂停/1×/2×/4×）。只显示状态、把点击转成回调；相机怎么动由场景管。

// ToolbarData 是工具栏的数据面（TS HomeToolbarProps；缩放是快读数，走 Volatiles）。
type ToolbarData struct {
	Mode  string // "pan" | "rotate"（game.CameraMode）
	Speed int    // 0 = 暂停
}

// ToolbarActions 是工具栏的回调。
type ToolbarActions struct {
	PickMode    func(mode string)
	Reset       func()
	TogglePause func()
	PickSpeed   func(speed int)
	Photo       func()
}

// toolbarStyle 是工具栏卡片（.home_toolbar：左下角 + 4 内距 + 按钮间距 2）。
func toolbarStyle() core.Style {
	s := barPanel()
	s.Direction = core.Row
	s.AlignItems = core.AlignCenter
	s.Gap = toolGap
	s.Padding = core.Symmetric(toolbarPad, toolbarPad)
	return s
}

// toolButton 是一枚 34px 图标键（.home_tool）。
func toolButton(id, icon string, active bool, press func()) core.Node {
	return core.View{
		TestID: id,
		StyleFunc: func() core.Style {
			s := toolStyle()
			if active {
				s = toolActive(s)
			}
			return s
		},
		OnPress:  func(core.PressEvent) { press() },
		Children: []core.Node{icons.Icon(icon, 18)},
	}
}

// rateButton 是倍率键（.home_tool-rate：1× / 2× / 4×）。
func rateButton(value int, active bool, press func()) core.Node {
	return core.View{
		TestID: "hud-speed-" + i18n.SpeedValue(value),
		StyleFunc: func() core.Style {
			s := toolStyle()
			s.MinWidth = core.Pt(toolRateMinW)
			s.Width = core.Pt(0) // auto：min-width 兜底
			s.Padding = core.Symmetric(0, toolRatePadX)
			if active {
				s = toolActive(s)
			}
			return s
		},
		OnPress: func(core.PressEvent) { press() },
		Children: []core.Node{core.Text{
			ContentFunc: func() string { return i18n.SpeedValue(value) },
			Style:       tabularText(),
		}},
	}
}

// Toolbar 是左下角工具栏（TS HomeToolbar）。
func Toolbar(d ToolbarData, v Volatiles, a ToolbarActions) core.Node {
	paused := d.Speed == 0
	// 缩放读数是快读数（滚轮期间连跳）：包小 Dynamic 只重绘文本。
	zoomText := core.Dynamic(func(*core.Scope) core.Node {
		_ = i18n.T()
		return core.Text{TestID: "hud-zoom", Content: i18n.ZoomValue(v.Zoom()), Style: tabularText()}
	})

	speedGroup := []core.Node{
		core.View{
			TestID: "hud-pause",
			StyleFunc: func() core.Style {
				s := toolStyle()
				if paused {
					s = toolActive(s)
				}
				return s
			},
			OnPress: func(core.PressEvent) { a.TogglePause() },
			Children: []core.Node{func() core.Node {
				if paused {
					return icons.Icon("Play", 18)
				}
				return icons.Icon("Pause", 18)
			}()},
		},
	}
	for _, value := range sim.GameSpeeds {
		value := value
		speedGroup = append(speedGroup, rateButton(value, !paused && d.Speed == value, func() {
			a.PickSpeed(value)
		}))
	}

	children := []core.Node{
		// 视角组（.home_toolbar-group）
		core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: toolGap},
			Children: []core.Node{
				toolButton("hud-mode-pan", "Pan", d.Mode == "pan", func() { a.PickMode("pan") }),
				toolButton("hud-mode-rotate", "Rotate", d.Mode == "rotate", func() { a.PickMode("rotate") }),
				toolButton("hud-reset", "Reset", false, a.Reset),
				// 缩放读数（.home_zoom：左侧一条竖线与按钮分开）
				core.View{
					Style: core.Style{
						MinWidth:     core.Pt(zoomMinW),
						Padding:      core.Edges{Left: zoomPadL, Right: zoomPadR},
						Borders:      core.Edges{Left: sepW},
						BorderColors: core.EdgeColors{Left: core.RGB(tokens.BorderSoft)},
						Color:        core.RGB(tokens.TextMuted),
						TextAlign:    core.TextAlignCenter,
					},
					Children: []core.Node{zoomText},
				},
				toolButton("hud-photo", "Camera", false, a.Photo),
			},
		},
		sepNode(toolSepMarginX),
		// 时间组
		core.View{
			Style:    core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: toolGap},
			Children: speedGroup,
		},
	}

	return core.View{
		TestID:   "hud-toolbar",
		Style:    toolbarStyle(),
		Children: children,
	}
}
