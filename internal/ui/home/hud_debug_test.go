package home

import (
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

// TestHudDebugBarOnlyInDev 钉住 TS HomeView 的 import.meta.env.DEV 门控：
// 开发构建（gamedebug.Enabled()）有调试栏，release 构建（-tags release）不渲染。
func TestHudDebugBarOnlyInDev(t *testing.T) {
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		hud := NewHud(cx)
		v := Volatiles{
			Clock: func() sim.GameClock { return sim.GameClock{Hours: 8} },
			Zoom:  func() float64 { return 1 },
			Stats: func() *game.SceneStats { return nil },
		}
		return hud.View(cx, HudData{Name: "Debug Gate", DayNightOn: true, WeatherFlowOn: true}, v, HudActions{})
	}, nsgotest.Size(1280, 800))
	app.Settle()
	// P9.4：DebugBar 退役（TS v0.4.16 删，调试切季/天气进 SettingsModal 开发者区）
	has := app.Exists("id:hud-debug")
	if has {
		t.Fatal("hud-debug 不应再出现（DebugBar 退役，功能进 SettingsModal）")
	}
}
