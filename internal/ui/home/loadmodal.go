package home

import (
	"log"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/tokens"
	"tiny-town-go/internal/ui/widgets"
)

// 载入弹窗（TS pages/home/LoadModal 96 行）：两槽行、行内确认流（载入 → 确认行 →
// 确认换局 / 取消）、Esc / backdrop 收。壳与重新开始弹窗同一套（.home_modal 一族），
// 槽内容在打开时由壳读好传进来（TS 同款）——这里只管展示与确认流。
//
// 样式出处 app.css .home_modal/.home_modal-backdrop/.home_modal-card/.home_modal-confirm
// /.home_modal-hint/.save_slot-title/.save_slot-actions，常量钉在 TestLoadModalStyles。
//
// 有意偏差：TS 挂载即 card.focus() 不搬——NSGo 点击不给焦点、Esc 走 OnKey 绑定
// （挂本 Dynamic 子 scope，收起即拆，与下拉同款），焦点语义在这里没有实际作用。
// 弹窗开着不暂停游戏（TS 同款：只有重新开始 / 建镇总结弹窗暂停）。

const (
	modalZ          = 100 // --z-modal
	modalCardW      = 420 // .home_modal-card width
	modalPad        = 24  // .home_modal-card padding
	modalGap        = 14  // .home_modal-card gap
	modalCardRadius = 16  // .home_modal-card border-radius
	modalHintGap    = 8   // .home_modal-confirm gap
)

// LoadModalState 是弹窗的槽内容（打开时由壳读好）。
type LoadModalState struct {
	Manual *sim.GameSave
	Auto   *sim.GameSave
}

// LoadModalActions 是载入弹窗的回调（壳层给）。
type LoadModalActions struct {
	Load   func(slot string) // 确认换局（TS handleLoad）
	Export func(slot string) // 槽存档导出 JSON
	Close  func()
}

// LoadModal 是游戏内存档面板（TS LoadModal）：空槽禁用载入；载入进确认行
// （红字提示 + 确认 / 取消）；确认才换局。
func LoadModal(open *core.Signal[bool], state *core.Signal[LoadModalState], confirming *core.Signal[string], a LoadModalActions) core.Node {
	return core.Dynamic(func(cx *core.Scope) core.Node {
		if !open.Get() {
			return core.View{}
		}
		// Esc 收（TS 模块自己挂 keydown）：绑在本 Dynamic 子 scope，收起即拆
		cx.OnKey("escape", func() {
			log.Printf("tiny-town/ui: 载入弹窗 Esc 收起")
			a.Close()
		})

		title := core.Text{
			ContentFunc: func() string { return i18n.T().Save.ModalTitle },
			Style:       tokens.TextStyle(tokens.SizeHead, tokens.WeightBold, core.RGB(tokens.TextStrong)),
		}

		// 行内动作区三态（TS row() 的 Show/Show 嵌套）：
		// 空槽 → 禁用载入；确认态 → .home_modal-confirm（红字一行 + 确认/取消）；
		// 平常 → .save_slot-actions（导出 + 载入）。
		row := func(slot string, save *sim.GameSave) core.Node {
			var actions core.Node
			switch {
			case save == nil:
				actions = widgets.SaveSlotBtn("home-load-"+slot+"-load", func() string { return i18n.T().Save.LoadAction }, "", false, false, func() {})
			case confirming.Get() == slot:
				actions = core.View{
					Style: core.Style{
						Direction:      core.Row,
						Wrap:           core.Wrap,
						AlignItems:     core.AlignCenter,
						JustifyContent: core.JustifyEnd,
						Gap:            modalHintGap,
					},
					Children: []core.Node{
						// .home_modal-hint：flex-basis 100% 占一行、红字右对齐
						core.View{
							Style: core.Style{Width: core.Pct(100), Direction: core.Row, JustifyContent: core.JustifyEnd},
							Children: []core.Node{core.Text{
								ContentFunc: func() string { return i18n.T().Save.ConfirmHint },
								Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.Danger)),
							}},
						},
						widgets.SaveSlotBtn("home-load-"+slot+"-confirm", func() string { return i18n.T().Save.Confirm }, "", true, true, func() {
							log.Printf("tiny-town/ui: 载入确认 slot=%s", slot)
							a.Load(slot)
						}),
						widgets.SaveSlotBtn("home-load-"+slot+"-cancel", func() string { return i18n.T().Save.Cancel }, "", true, false, func() {
							confirming.Set("")
						}),
					},
				}
			default:
				actions = core.View{
					Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, Gap: modalHintGap},
					Children: []core.Node{
						widgets.SaveSlotBtn("home-load-"+slot+"-export", func() string { return i18n.T().Save.Export }, "", true, false, func() {
							a.Export(slot)
						}),
						widgets.SaveSlotBtn("home-load-"+slot+"-load", func() string { return i18n.T().Save.LoadAction }, "", true, false, func() {
							// TS setConfirming(slot)：换行 / 取消都回普通态
							confirming.Set(slot)
						}),
					},
				}
			}
			return widgets.SaveSlotRow(slot, save, actions)
		}

		st := state.Get()
		return core.View{
			TestID: "home-load-modal",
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
				// .home_modal-backdrop：整屏压暗 + 毛玻璃 + 点击收
				core.View{
					TestID: "home-load-backdrop",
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
						log.Printf("tiny-town/ui: 载入弹窗 backdrop 收起")
						a.Close()
					},
				},
				// .home_modal-card
				core.View{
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
					Children: []core.Node{title, row("manual", st.Manual), row("auto", st.Auto)},
				},
			},
		}
	})
}
