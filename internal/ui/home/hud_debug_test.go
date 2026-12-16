package home

import (
	"testing"

	"github.com/nsgo-dev/game/pkg/tooling/gamedebug"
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
	has := app.Exists("id:hud-debug")
	if has != gamedebug.Enabled() {
		t.Fatalf("hud-debug exists=%v, gamedebug.Enabled()=%v", has, gamedebug.Enabled())
	}
}
