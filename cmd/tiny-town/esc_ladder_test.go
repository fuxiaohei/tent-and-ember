package main

// esc_ladder_test.go：Esc 分层让位（5.6-1）——Esc 取消放置；弹窗开着时梯子休眠
// （Esc 归弹窗、放置不受影响，OnKey 模态让位的原生语义）。
// 人物卡层与 photo/chronicle 钩子（5.8/5.9 接）走 dev 实机手测。
//
// 跑法：go test ./cmd/tiny-town -run TestEscLadder

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/ui"
)

// modeSpy 记场景收到的放置模式（空桩不记事，这里只记这一件）：
// true = 进入/换放置模式，false = 取消。
type modeSpy struct {
	game.NullScene
	placing []bool
}

func (m *modeSpy) SetBuildMode(b *game.BuildMode) {
	m.placing = append(m.placing, b != nil)
}

func TestEscLadder(t *testing.T) {
	t.Setenv("TINY_TOWN_SAVE_DIR", t.TempDir())
	if err := nsgotest.RegisterFont(fonts.Baloo2); err != nil {
		t.Fatalf("注册字体：%v", err)
	}
	spy := &modeSpy{}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return ui.Root(ui.Config{Title: "Tiny Town Esc", Version: "test", SceneFactory: func(game.SceneOptions) (game.Scene, error) {
			return spy, nil
		}})(cx)
	}, nsgotest.Size(1280, 800))

	// —— 进游戏 ——
	app.WaitFor("id:start-new-card", 3*time.Second)
	app.Press("id:start-new-card")
	app.Clear("id:start-name-input")
	app.Type("id:start-name-input", "Esc Test")
	app.Press("id:start-go")
	app.WaitFor("id:start-loading", 3*time.Second)
	advanceReal(app, 1650*time.Millisecond)
	app.WaitForGone("id:start-loading", 3*time.Second)
	app.WaitFor("id:hud-time", 3*time.Second)

	// —— 进放置（营地大卡）→ Esc 取消 ——
	app.Press("id:hud-build-card")
	app.Settle()
	if n := len(spy.placing); n == 0 || !spy.placing[n-1] {
		t.Fatalf("进放置后场景没收到放置模式：%v", spy.placing)
	}
	app.Key("Escape")
	app.Settle()
	if n := len(spy.placing); n < 2 || spy.placing[n-1] {
		t.Fatalf("Esc 没取消放置：%v", spy.placing)
	}

	// —— 再进放置 + 开载入弹窗 → Esc 归弹窗（梯子休眠），放置不受影响 ——
	app.Press("id:hud-build-card")
	app.Settle()
	app.Press("id:hud-load")
	app.WaitFor("id:home-load-modal", 3*time.Second)
	before := len(spy.placing)
	app.Key("Escape")
	app.WaitForGone("id:home-load-modal", 3*time.Second)
	if len(spy.placing) != before {
		t.Fatalf("弹窗开着时 Esc 动了放置（梯子该休眠）：%v", spy.placing)
	}

	// —— 弹窗收了再 Esc：这回取消放置 ——
	app.Key("Escape")
	app.Settle()
	if n := len(spy.placing); n < 2 || spy.placing[n-1] {
		t.Fatalf("弹窗收起后 Esc 没取消放置：%v", spy.placing)
	}
}
