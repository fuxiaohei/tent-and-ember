package home

import (
	"log"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/widgets"
)

// 重新开始 modal（TS pages/home/RestartModal 57 行）：「重新开始？」——
// 保存并重开 / 直接重开 / 放弃。前两个都回启动页，只差写不写自动存档；
// 壳走 modalShell（与读档弹窗同套），**开着时游戏暂停**由壳层负责
// （open 记 speedBeforeModal → SetSpeed(0)，close 恢复）。
//
// 样式出处 app.css .home_modal-confirm（三钮右对齐；主钮 .home_modal-btn-go
// 已烘进 widgets.SaveSlotBtn 的 primary 变体）。

// RestartModalActions 是重开弹窗的回调（壳层给）。
type RestartModalActions struct {
	SaveRestart func() // 保存并重开：先写自动存档（失败照样走，提示归启动页）
	Restart     func() // 直接重开
	Close       func() // 放弃 / Esc / backdrop
}

// RestartModal 是重新开始弹窗（TS RestartModal）。
func RestartModal(open *core.Signal[bool], a RestartModalActions) core.Node {
	return core.Dynamic(func(cx *core.Scope) core.Node {
		if !open.Get() {
			return core.View{}
		}
		// .home_modal-confirm：按钮行右对齐（TS flex-wrap justify-end）
		confirmRow := core.View{
			Style: core.Style{Direction: core.Row, AlignItems: core.AlignCenter, JustifyContent: core.JustifyEnd, Gap: modalHintGap},
			Children: []core.Node{
				widgets.SaveSlotBtn("home-restart-save", func() string { return i18n.T().Restart.SaveRestart }, "Save", true, true, func() {
					log.Printf("tiny-town/ui: 保存并重开")
					a.SaveRestart()
				}),
				widgets.SaveSlotBtn("home-restart-direct", func() string { return i18n.T().Restart.Restart }, "Restart", true, false, func() {
					log.Printf("tiny-town/ui: 直接重开")
					a.Restart()
				}),
				widgets.SaveSlotBtn("home-restart-cancel", func() string { return i18n.T().Restart.Cancel }, "X", true, false, func() {
					log.Printf("tiny-town/ui: 重开放弃")
					a.Close()
				}),
			},
		}
		return modalShell(cx, "home-restart-modal",
			func() string { return i18n.T().Restart.Title },
			a.Close,
			confirmRow,
		)
	})
}
