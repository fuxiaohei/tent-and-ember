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
// 确认换局 / 取消）。壳走 modalShell（与重开弹窗同套，TS 同款）；槽内容在打开时
// 由壳层读好传进来——这里只管展示与确认流。
//
// 有意偏差与样式出处见 modal.go 头注。弹窗开着不暂停游戏（TS 同款：只有
// 重新开始 / 建镇总结弹窗暂停）。

// LoadModalState 是弹窗的槽内容（打开时由壳读好）。
type LoadModalState struct {
	Manual  *sim.GameSave
	Manual2 *sim.GameSave
	Auto    *sim.GameSave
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

		// 行内动作区三态（TS row() 的 Show/Show 嵌套）：
		// 空槽 → 禁用载入；确认态 → .home_modal-confirm（红字一行 + 确认/取消）；
		// 平常 → .save_slot-actions（导出 + 载入）。
		row := func(slot string, save *sim.GameSave) core.Node {
			var actions core.Node
			switch {
			case save == nil:
				actions = widgets.SaveSlotBtn("home-load-"+slot+"-load", func() string { return i18n.T().Save.LoadAction }, "", false, false, func() {})
			case confirming.Get() == slot:
				// .home_modal-confirm（TS flex-wrap 右对齐的等价：红字一行 + 按钮行）；
				// 列宽吃内容、行内信息侧收缩换行（NSGo 默认不缩，见差异账本第 1 条）。
				actions = core.View{
					Style: core.Style{Direction: core.Column, Gap: modalHintGap, AlignItems: core.AlignEnd},
					Children: []core.Node{
						core.Text{
							ContentFunc: func() string { return i18n.T().Save.ConfirmHint },
							Style:       tokens.TextStyle(tokens.SizeBody, tokens.WeightRegular, core.RGB(tokens.Danger)),
						},
						core.View{
							Style: core.Style{Direction: core.Row, Gap: modalHintGap},
							Children: []core.Node{
								widgets.SaveSlotBtn("home-load-"+slot+"-confirm", func() string { return i18n.T().Save.Confirm }, "", true, true, func() {
									log.Printf("tiny-town/ui: 载入确认 slot=%s", slot)
									a.Load(slot)
								}),
								widgets.SaveSlotBtn("home-load-"+slot+"-cancel", func() string { return i18n.T().Save.Cancel }, "", true, false, func() {
									confirming.Set("")
								}),
							},
						},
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
		return modalShell(cx, "home-load-modal",
			func() string { return i18n.T().Save.ModalTitle },
			a.Close,
			row("manual", st.Manual),
			row("manual2", st.Manual2),
			row("auto", st.Auto),
		)
	})
}
