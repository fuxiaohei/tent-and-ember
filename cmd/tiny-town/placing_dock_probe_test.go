package main

// placing_dock_probe_test.go：排障探针——进放置后建造坞文字重影/撕裂（用户实机
// 抓包：多一个「取消」钮就出、点取消恢复）。桩场景直接调 OnPlace 把营地建出来，
// 走完整三钮态，每态一张截图对比。定位后可删（或转回归）。
//
// 跑法：TINY_TOWN_SHOTS=1 go tool nsgo test -target macos -run TestPlacingDockProbe ./cmd/tiny-town

import (
	"os"
	"sync/atomic"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/sim"

	"tiny-town-go/internal/game"
)

// placeScene 空场景桩 + 记下 OnPlace：测试直接喂格子把建筑落下去（NullScene
// 不回事件，营地建不出来，到不了三钮态）。
type placeScene struct {
	game.NullScene
	onPlace func(sim.TileCoord) bool
}

func TestPlacingDockProbe(t *testing.T) {
	var scene *placeScene
	app := startGameApp(t, func(opts game.SceneOptions) (game.Scene, error) {
		scene = &placeScene{onPlace: opts.OnPlace}
		return scene, nil
	})

	// —— 进放置（营地大卡）→ 找一格能落的地把营地建出来 ——
	// 落位要走 App.Post（target 下 app 在自己的 goroutine，直调 OnPlace 会
	// 撞「reactive graph belongs to another goroutine」）。
	app.Press("id:hud-build-card")
	app.Settle()
	var placed atomic.Bool
	app.Post(func() {
		// 全图扫（包内坐标）：v0.4.16 起 base-camp 要三条活路（P9.1），角落窗口
		// 会偶发没有合法格——地图生成保证主岛三样俱全（TS 0.4.11-2 口径），
		// 扫全图必有落点。
		for row := 0; row < sim.GridFrame.Rows && !placed.Load(); row++ {
			for col := 0; col < sim.GridFrame.Cols && !placed.Load(); col++ {
				if scene.onPlace(sim.TileCoord{Col: col, Row: row}) {
					placed.Store(true)
				}
			}
		}
	})
	app.Settle()
	if !placed.Load() {
		t.Fatalf("没有能落营地的格子")
	}
	advanceReal(app, 1200*time.Millisecond) // 快照对齐 CampBuilt
	app.WaitFor("id:hud-build-menu-toggle", 3*time.Second)
	shotPage(t, app, "dock-2btn.png")

	// —— 两轮「开菜单选一座 → 三钮态 → 取消」：看是稳定复现还是时好时坏 ——
	for round := 1; round <= 10; round++ {
		app.Press("id:hud-build-menu-toggle")
		app.WaitFor("id:hud-build-menu", 3*time.Second)
		app.Press("id:hud-build-item-lumber-camp")
		app.Settle()
		shotPage(t, app, "dock-3btn-"+string(rune('a'+round-1))+".png")
		app.Key("Escape")
		app.Settle()
		shotPage(t, app, "dock-2btn-"+string(rune('a'+round-1))+".png")
	}
}

// TestPlacingDockProbeReal 同流程走真场景（NullScene 探针渲染干净，用户现场是
// 真 GPU 画布 + 3D 场景在跑——变量就在这）。落位靠真点击画布，位置逐个试。
func TestPlacingDockProbeReal(t *testing.T) {
	if os.Getenv("TINY_TOWN_SHOTS") == "" {
		t.Skip("真场景探针只为截图（TINY_TOWN_SHOTS=1 + -target 跑）：headless 软件光栅化跑不动整局")
	}
	app := startGameApp(t, nil)
	app.WaitFor("id:scene-gpu", 5*time.Second)
	advanceReal(app, 1*time.Second)

	// —— 进放置 → 真点击画布找一格能落的地 ——
	app.Press("id:hud-build-card")
	app.Settle()
	for _, p := range []core.Point{
		{X: 640, Y: 400}, {X: 500, Y: 300}, {X: 800, Y: 300},
		{X: 500, Y: 500}, {X: 800, Y: 500}, {X: 640, Y: 250},
		{X: 400, Y: 400}, {X: 900, Y: 400},
	} {
		// 零位移拖拽 = 点击：场景收的是 OnMouseDown/Up（画布不是 pressable）；
		// DragAt 的 path 是相对位移，传零向量才停在原地。
		app.DragAt("id:scene-gpu", p, core.Point{})
		app.Settle()
		if app.Find("id:hud-build-menu-toggle") != nil {
			break
		}
	}
	advanceReal(app, 1200*time.Millisecond)
	if app.Find("id:hud-build-menu-toggle") == nil {
		t.Fatalf("画布点击没把营地落下去")
	}
	shotPage(t, app, "real-dock-2btn.png")

	// —— 开菜单选一座 → 三钮态（复现现场）→ 取消 ——
	for round := 1; round <= 10; round++ {
		app.Press("id:hud-build-menu-toggle")
		app.WaitFor("id:hud-build-menu", 3*time.Second)
		app.Press("id:hud-build-item-lumber-camp")
		app.Settle()
		shotPage(t, app, "real-dock-3btn-"+string(rune('a'+round-1))+".png")
		app.Key("Escape")
		app.Settle()
		shotPage(t, app, "real-dock-2btn-"+string(rune('a'+round-1))+".png")
	}
}
