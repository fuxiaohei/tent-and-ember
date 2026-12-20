package main

// input_test.go：输入枢纽行为（5.6）——
//   TestEscLadder：Esc 分层让位（取消放置；弹窗开着梯子休眠、Esc 归弹窗）。
//   TestSpaceGate：空格暂停四道闸口（切换/修饰键不抢/焦点在按钮不抢/弹窗让位）。
// 人物卡层与 photo/chronicle 钩子（5.8/5.9 接）走 dev 实机手测。
//
// 跑法：go test ./cmd/tiny-town -run "TestEscLadder|TestSpaceGate"

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/internal/game"
	"tiny-town-go/internal/ui"
)

// startGameApp 进一局游戏（名字必填路径）；factory 直通 ui.Config.SceneFactory，
// nil = 真场景（探针要看真 GPU 画布），行为测试显式给 game.NullSceneFactory。
func startGameApp(t *testing.T, factory func(game.SceneOptions) (game.Scene, error)) *nsgotest.App {
	t.Helper()
	t.Setenv("TINY_TOWN_SAVE_DIR", t.TempDir())
	if err := nsgotest.RegisterFont(fonts.Baloo2); err != nil {
		t.Fatalf("注册字体：%v", err)
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return ui.Root(ui.Config{Title: "Tent & Ember input", Version: "test", SceneFactory: factory})(cx)
	}, nsgotest.Size(1280, 800),
		// 桌面环境：无环境时只有文本框吃焦点，按钮 Focus 不动（TestSpaceGate 要验
		// KeyAuto：焦点在按钮上空格按按钮不抢暂停）。
		nsgotest.Environment(core.Environment{OS: core.OSMacOS, Idiom: core.IdiomDesktop}))
	app.WaitFor("id:start-new-card", 3*time.Second)
	app.Press("id:start-new-card")
	app.Clear("id:start-name-input")
	app.Type("id:start-name-input", "Input Test")
	app.Press("id:start-go")
	app.WaitFor("id:start-loading", 3*time.Second)
	advanceReal(app, 1650*time.Millisecond)
	app.WaitForGone("id:start-loading", 3*time.Second)
	app.WaitFor("id:hud-timecard", 3*time.Second)
	return app
}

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
	spy := &modeSpy{}
	app := startGameApp(t, func(game.SceneOptions) (game.Scene, error) { return spy, nil })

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
	app.Press("id:hud-settings")
	app.Settle()
	app.Press("id:hud-load")
	app.WaitFor("id:home-load-modal", 3*time.Second)
	before := len(spy.placing)
	app.Key("Escape")
	app.WaitForGone("id:home-load-modal", 3*time.Second)
	if len(spy.placing) != before {
		t.Fatalf("弹窗开着时 Esc 动了放置（梯子该休眠）：%v", spy.placing)
	}

	// —— 弹窗收了再 Esc：这回取消放置（P9.4 settings 层可能还在——多关一层）——
	app.Key("Escape")
	app.Settle()
	app.Key("Escape")
	app.Settle()
	if n := len(spy.placing); n < 2 || spy.placing[n-1] {
		t.Fatalf("弹窗收起后 Esc 没取消放置：%v", spy.placing)
	}
}

// clockTicks 推进现实时间直到时钟跳一格（预算内）：返回是否还在走。
// 时钟跳格不均匀（实测 1500ms 窗口有空窗：+10/+0/+10/+10）——
// 断言「还在走」要轮询别赌窗口，「停了」才用固定长窗。
func clockTicks(t *testing.T, app *nsgotest.App, budget time.Duration) bool {
	t.Helper()
	before := app.Find("id:hud-clock").Text
	for waited := time.Duration(0); waited < budget; waited += 500 * time.Millisecond {
		advanceReal(app, 500*time.Millisecond)
		if app.Find("id:hud-clock").Text != before {
			return true
		}
	}
	return false
}

func TestSpaceGate(t *testing.T) {
	app := startGameApp(t, game.NullSceneFactory)

	// —— 按住空格：只切一次暂停（auto-repeat 由 Repeat 缺省吞掉）——
	// 第一发 Down 是真按下（切到暂停）；按住中的第二发是 repeat，漏了会翻回运行。
	app.KeyDown("space")
	app.KeyDown("space") // 自动连发：不该再触发
	app.KeyUp("space")
	app.Settle()
	paused := app.Find("id:hud-clock").Text
	advanceReal(app, 2500*time.Millisecond)
	if still := app.Find("id:hud-clock").Text; still != paused {
		t.Fatalf("按住空格连发了暂停（repeat 该吞掉）：%s → %s", paused, still)
	}

	// —— 空格恢复（时钟是探针）——
	app.Key("space")
	if !clockTicks(t, app, 4*time.Second) {
		t.Fatalf("空格没恢复（时钟没再走）")
	}

	// —— 修饰键组合不抢（ctrl+space 留给系统/输入法）：裸 space 绑定不匹配
	// 修饰组合（键名精确拼接），实测时钟照走 ——
	app.Key("ctrl+space")
	if !clockTicks(t, app, 4*time.Second) {
		t.Fatalf("ctrl+space 抢了暂停（该不匹配裸 space 绑定）")
	}

	// —— 弹窗开着：空格让位（不暂停；载入弹窗不暂停游戏，时钟该照走）——
	// 排在焦点段之前：焦点在按钮上时空格被 KeyAuto 吃去按按钮，弹窗 guard
	// 就测不到了（假阳性）。
	app.Press("id:hud-settings")
	app.Settle()
	app.Press("id:hud-load")
	app.WaitFor("id:home-load-modal", 3*time.Second)
	app.Key("space")
	if clockTicks(t, app, 4*time.Second) {
		t.Fatalf("弹窗开着时空格抢了暂停（该让位）")
	}
	app.Key("Escape")
	app.WaitForGone("id:home-load-modal", 3*time.Second)

	// —— 焦点在按钮上：空格按的是按钮、不抢暂停 ——
	app.Focus("id:hud-save")
	app.Key("space")
	app.Settle()
	if _, err := os.Stat(filepath.Join(os.Getenv("TINY_TOWN_SAVE_DIR"), "save-manual.json")); err != nil {
		t.Fatalf("焦点在保存钮上时空格没按下按钮：%v", err)
	}
	// P9.4 modal 开着=游戏暂停（SetPaused）：时钟不走是正确态（空格只按按钮、不 toggle 暂停）
	if clockTicks(t, app, 2*time.Second) {
		t.Fatalf("焦点在按钮上空格抢了暂停（modal 开着该保持暂停）")
	}
}
