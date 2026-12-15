package home

import (
	"strings"
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
)

func TestV048LoadModalThreeSlots(t *testing.T) {
	tr := i18n.T()
	save := func(seed uint32) *sim.GameSave {
		return &sim.GameSave{Version: 1, Seed: seed, Name: "Town", Seconds: 1234}
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		open := core.NewSignal[bool](cx, true)
		state := core.NewSignal[LoadModalState](cx, LoadModalState{
			Manual: save(1), Manual2: save(2), Auto: save(3),
		})
		confirming := core.NewSignal[string](cx, "")
		return LoadModal(open, state, confirming, LoadModalActions{
			Load: func(string) {}, Export: func(string) {}, Close: func() {},
		})
	}, nsgotest.Size(800, 600))
	app.Settle()
	all := strings.Join(app.Texts(), "|")
	for _, need := range []string{tr.Save.SlotManual1, tr.Save.SlotManual2, tr.Save.SlotAuto} {
		if !strings.Contains(all, need) {
			t.Errorf("载入弹窗缺槽名 %q：%s", need, all)
		}
	}
	for _, id := range []string{"home-load-manual-load", "home-load-manual2-load", "home-load-auto-load"} {
		if !app.Exists("id:" + id) {
			t.Errorf("载入弹窗缺槽行按钮 %s", id)
		}
	}
	// 空槽按钮按了不触发载入；非空槽按了进确认行
	loaded := []string{}
	app2 := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		open := core.NewSignal[bool](cx, true)
		state := core.NewSignal[LoadModalState](cx, LoadModalState{Manual: save(1)})
		confirming := core.NewSignal[string](cx, "")
		return LoadModal(open, state, confirming, LoadModalActions{
			Load: func(slot string) { loaded = append(loaded, slot) }, Export: func(string) {}, Close: func() {},
		})
	}, nsgotest.Size(800, 600))
	app2.Settle()
	app2.Press("id:home-load-manual2-load")
	if len(loaded) != 0 {
		t.Errorf("空槽按了触发载入：%v", loaded)
	}
	app2.Press("id:home-load-manual-load")
	app2.Settle()
	if !app2.Exists("id:home-load-manual-confirm") {
		t.Fatal("非空槽按载入没进确认行")
	}
	app2.Press("id:home-load-manual-confirm")
	if len(loaded) != 1 || loaded[0] != "manual" {
		t.Errorf("确认载入 = %v", loaded)
	}
}
