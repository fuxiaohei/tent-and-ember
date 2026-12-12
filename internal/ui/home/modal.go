package home

import (
	"log"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/tokens"
)

// 弹窗壳（TS .home_modal 一族）：全屏压暗 backdrop（点外面收）+ 居中卡片。
// 载入 / 重开两弹窗同用（TS「壳与读档弹窗同一套」的口径）。
//
// 样式出处 app.css .home_modal/.home_modal-backdrop/.home_modal-card/.save_slot-title，
// 常量钉在 TestLoadModalStyles。Esc 绑定挂调用方 Dynamic 的子 scope（收起即拆）。
//
// 有意偏差：TS 挂载即 card.focus() 不搬——NSGo 点击不给焦点、Esc 走 OnKey 绑定，
// 焦点语义在这里没有实际作用。backdrop 的毛玻璃是直角全屏，无圆角外漏问题。

const (
	modalZ          = 100 // --z-modal
	modalCardW      = 420 // .home_modal-card width
	modalPad        = 24  // .home_modal-card padding
	modalGap        = 14  // .home_modal-card gap
	modalCardRadius = 16  // .home_modal-card border-radius
	modalHintGap    = 8   // .home_modal-confirm gap
)

// modalShell 建一个弹窗：title 是卡片标题（订阅语言信号），onClose 是 Esc / backdrop
// 的收起口。content 是卡片里标题之下的行。
func modalShell(cx *core.Scope, testID string, title func() string, onClose func(), content ...core.Node) core.Node {
	// Esc 收（TS 模块自己挂 keydown）：绑在本 Dynamic 子 scope，收起即拆
	cx.OnKey("escape", func() {
		log.Printf("tiny-town/ui: 弹窗 Esc 收起 (%s)", testID)
		onClose()
	})

	children := []core.Node{core.Text{
		ContentFunc: title,
		Style:       tokens.TextStyle(tokens.SizeHead, tokens.WeightBold, core.RGB(tokens.TextStrong)),
	}}
	children = append(children, content...)

	return core.View{
		TestID: testID,
		// listbox 同款 aria（TS role="dialog" aria-modal aria-label）
		Role:      core.RoleDialog,
		LabelFunc: title,
		// .home_modal：fixed inset 0 + 卡片居中
		Style: core.Style{
			Position:       core.Absolute,
			Top:            core.Pt(0),
			Right:          core.Pt(0),
			Bottom:         core.Pt(0),
			Left:           core.Pt(0),
			ZIndex:         modalZ,
			Direction:      core.Row,
			AlignItems:     core.AlignCenter,
			JustifyContent: core.JustifyCenter,
		},
		Children: []core.Node{
			// .home_modal-backdrop：整屏压暗 + 毛玻璃 + 点外面收
			core.View{
				TestID: testID + "-backdrop",
				Style: core.Style{
					Position:        core.Absolute,
					Top:             core.Pt(0),
					Right:           core.Pt(0),
					Bottom:          core.Pt(0),
					Left:            core.Pt(0),
					Background:      core.RGBA(0xeaeaea, 0.6),
					BackdropFilters: []core.Filter{core.Blur(2)},
					PointerEvents:   core.PointerEventsOn,
					Cursor:          core.CursorPointer,
				},
				OnPress: func(core.PressEvent) {
					log.Printf("tiny-town/ui: 弹窗 backdrop 收起 (%s)", testID)
					onClose()
				},
			},
			// .home_modal-card：吞掉自己的空白点击（backdrop 在底下，
			// 不吞的话点卡片空白会当成点外面关弹窗）
			core.View{
				TestID:  testID + "-card",
				OnPress: func(core.PressEvent) {},
				Style: core.Style{
					Position:     core.Relative,
					Direction:    core.Column,
					Gap:          modalGap,
					Width:        core.Pt(modalCardW),
					Padding:      core.All(modalPad),
					BorderWidth:  1,
					BorderColor:  core.RGB(tokens.Border),
					CornerRadius: modalCardRadius,
					Background:   core.RGBA(0xffffff, 0.95),
				},
				Children: children,
			},
		},
	}
}
