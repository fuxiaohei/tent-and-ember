package start

import (
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
	"tiny-town-go/internal/ui/i18n"
)

func TestV048LoadGamePanelThreeSlots(t *testing.T) {
	t.Setenv("TINY_TOWN_SAVE_DIR", t.TempDir())
	if !game.WriteSave(game.SlotManual, sim.GameSave{Version: 1, Seed: 1, Name: "One", Seconds: 100}) ||
		!game.WriteSave(game.SlotAuto, sim.GameSave{Version: 1, Seed: 3, Name: "Three", Seconds: 300}) {
		t.Fatal("写测试存档失败")
	}
	var chosen *Round
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return loadGamePanel(cx, func(r Round) { chosen = &r })
	}, nsgotest.Size(800, 700))
	app.Settle()
	for _, slot := range []string{"manual", "manual2", "auto"} {
		if !app.Exists("id:start-load-" + slot + "-load") {
			t.Errorf("载入面板缺 %s 槽行按钮", slot)
		}
	}
	// 空槽按了不开始；有档点载入直接开局
	app.Press("id:start-load-manual2-load")
	if chosen != nil {
		t.Fatalf("空槽触发了开局：%+v", chosen)
	}
	app.Press("id:start-load-auto-load")
	if chosen == nil || chosen.Name != "Three" || chosen.Save == nil || chosen.Save.Seed != 3 {
		t.Fatalf("自动槽载入结果 = %+v", chosen)
	}
	_ = i18n.T()
}
