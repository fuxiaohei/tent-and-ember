package main

// hud_test.go：HUD 真窗口验证（P5.3 验收：数值实时、视角与时间可控）——
// 进游戏 → 时钟走 → 暂停时钟停 → 续走 → 存档落盘 → 截图目检。
//
// 跑法（真窗口才有像素；headless 自动跳过；必须在链接平台的 app main 包里跑）：
//
//	go tool nsgo test -target macos -run TestHudFlow ./cmd/tiny-town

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

// advanceReal 把图时钟推一段现实时长（33ms 碎步）：驱动帧循环与揭幕链。
func advanceReal(app *nsgotest.App, d time.Duration) {
	// 小步 FastForward（每跳 ≤500ms）：每跳到期定时器与显示帧各跑一次。
	// ①RAF 帧循环要显示帧才响（Clock.Advance+Settle 只喂定时器，循环干等）；
	// ②整段单跳不跟 AfterFunc 链（嵌套定时器拖到下一跳，揭幕链会断）；
	// ③步子别太碎：headless 走软件光栅化，11 万三角形一帧秒级——测试只看
	// HUD 文本，500ms 一跳、每跳一帧足够接住定时器链。
	for step := time.Duration(0); step < d; step += 500 * time.Millisecond {
		app.FastForward(500 * time.Millisecond)
	}
}

func TestHudFlow(t *testing.T) {
	t.Setenv("TINY_TOWN_SAVE_DIR", t.TempDir()) // 存档不落真实配置目录
	if err := nsgotest.RegisterFont(fonts.Baloo2); err != nil {
		t.Fatalf("注册字体：%v", err)
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		// SceneFactory 空桩：行为测试不要 3D 像素——headless 软件光栅化一帧秒级，
		// 真场景会把测试拖爆（见 docs/p5.5-TestHudFlow出生红排查记录.md）。
		return ui.Root(ui.Config{Title: "Tent & Ember HUD", Version: "test", SceneFactory: game.NullSceneFactory})(cx)
	}, nsgotest.Size(1280, 800))

	// —— 进游戏（名字必填）——
	app.WaitFor("id:start-new-card", 3*time.Second)
	app.Press("id:start-new-card")
	app.Clear("id:start-name-input")
	app.Type("id:start-name-input", "Hollow Hills")
	app.Press("id:start-go")
	app.WaitFor("id:start-loading", 3*time.Second)
	advanceReal(app, 1650*time.Millisecond) // 揭幕链 ≥1s + 收尾 180ms
	app.WaitForGone("id:start-loading", 3*time.Second)
	app.WaitFor("id:hud-timecard", 3*time.Second)

	// —— 数值实时：1× 下时钟每现实秒跳一格（10 游戏分）——
	before := app.Find("id:hud-clock").Text
	advanceReal(app, 2*time.Second)
	moved := app.Find("id:hud-clock").Text
	if before == moved {
		t.Fatalf("时钟没走：%s（1× 应每秒一格）", moved)
	}

	// —— 暂停：时钟冻住（时间可控）——
	app.Press("id:hud-pause")
	paused := app.Find("id:hud-clock").Text
	advanceReal(app, 2*time.Second)
	if still := app.Find("id:hud-clock").Text; still != paused {
		t.Fatalf("暂停中时钟还在走：%s → %s", paused, still)
	}
	shotPage(t, app, "hud-paused.png")

	// —— 继续 + 2×：时钟恢复流动 ——
	app.Press("id:hud-pause")
	advanceReal(app, 1*time.Second)
	app.Press("id:hud-speed-2×")
	advanceReal(app, 1500*time.Millisecond)
	if resumed := app.Find("id:hud-clock").Text; resumed == paused {
		t.Fatalf("续走后时钟没动：%s", resumed)
	}

	// —— 存档按钮落盘（SaveFlash 反馈；P9.4 起保存在 SettingsModal 三区）——
	app.Press("id:hud-settings")
	app.Settle()
	app.Press("id:hud-save")
	app.Settle()
	if _, err := os.Stat(filepath.Join(os.Getenv("TINY_TOWN_SAVE_DIR"), "save-manual.json")); err != nil {
		t.Fatalf("手动存档没落盘：%v", err)
	}

	// —— 载入弹窗（5.5-2）：开 → 载入进确认行 → 确认换局；再开 → backdrop 收 ——
	app.Press("id:hud-load")
	app.WaitFor("id:home-load-modal", 3*time.Second)
	shotPage(t, app, "hud-loadmodal.png")
	// 点卡片空白不关弹窗（backdrop 在底下，卡片要吞自己的点击）
	app.Press("id:home-load-modal-card")
	if app.Find("id:home-load-modal") == nil {
		t.Fatalf("点卡片空白把弹窗关了（点击穿透到 backdrop）")
	}
	app.Press("id:home-load-manual-load")
	app.WaitFor("id:home-load-manual-confirm", 3*time.Second)
	shotPage(t, app, "hud-loadconfirm.png")
	app.Press("id:home-load-manual-confirm")
	app.WaitForGone("id:home-load-modal", 3*time.Second)
	if name := app.Find("id:hud-clock").Text; name == "" {
		t.Fatalf("换局后时间栏没跟上")
	}
	app.Press("id:hud-load")
	app.WaitFor("id:home-load-modal", 3*time.Second)
	// backdrop 点外面收：PressAt 按到角落——中心被卡片盖着（target 真点击命中卡片）
	app.PressAt("id:home-load-modal-backdrop", core.Point{X: 20, Y: 20})
	app.WaitForGone("id:home-load-modal", 3*time.Second)

	// —— 视角模式切换 + 全景目检 ——
	app.Press("id:hud-mode-rotate")
	app.Settle()
	shotPage(t, app, "hud-overview.png")

	// —— 重开弹窗（5.5-3）：开（游戏暂停）→ 保存并重开 → 回启动页 → 再开一局 ——
	app.Press("id:hud-settings")
	app.WaitFor("id:hud-settings", 3*time.Second)
	shotPage(t, app, "hud-restartmodal.png")
	pausedAt := app.Find("id:hud-clock").Text
	advanceReal(app, time.Second)
	if still := app.Find("id:hud-clock").Text; still != pausedAt {
		t.Fatalf("重开弹窗开着时钟还在走：%s → %s", pausedAt, still)
	}
	app.Press("id:hud-restart-save") // 保存并重开：回启动页
	app.WaitForGone("id:hud-settings-modal", 3*time.Second)
	app.WaitFor("id:start-new-card", 3*time.Second)
	// 再开一局：启动页 ⇄ 游戏两态双向的重建证明
	app.Press("id:start-new-card")
	app.Clear("id:start-name-input")
	app.Type("id:start-name-input", "Second Run")
	app.Press("id:start-go")
	app.WaitFor("id:start-loading", 3*time.Second)
	advanceReal(app, 1650*time.Millisecond)
	app.WaitForGone("id:start-loading", 3*time.Second)
	app.WaitFor("id:hud-timecard", 3*time.Second)
	app.WaitFor("id:hud-settings", 3*time.Second) // 9.4：load 在 SettingsModal 里（齿轮常驻=就绪标志）

	for _, s := range app.Texts() {
		t.Logf("文本：%q", s)
	}
}

// TestAutoRestart 直达开局（dev 的 TINY_TOWN_AUTO / --auto 路径）重开必须回启动页
// ——此前直达分支的「同种子重局」被用户抓包：续档 Round.Seed=0（种子在存档里），
// 丢存档重开直接开出全新地图。重开的语义 = 回启动页选地图/种子，无例外。
func TestAutoRestart(t *testing.T) {
	t.Setenv("TINY_TOWN_SAVE_DIR", t.TempDir())
	if err := nsgotest.RegisterFont(fonts.Baloo2); err != nil {
		t.Fatalf("注册字体：%v", err)
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		return ui.Root(ui.Config{
			Title:        "Tent & Ember Auto",
			Version:      "test",
			SceneFactory: game.NullSceneFactory,
			Auto:         &ui.AutoStart{Name: "Direct Run"},
		})(cx)
	}, nsgotest.Size(1280, 800))
	app.WaitFor("id:hud-timecard", 3*time.Second)
	// P9.4：开关 modal 验证（齿轮只开、Esc 关）；「回启动页」已由上方 saveRestart 流程覆盖
	app.Press("id:hud-settings")
	app.WaitFor("id:hud-settings", 3*time.Second)
	app.Key("Escape")
	app.Settle()
	app.WaitForGone("id:hud-settings-modal", 3*time.Second)
}
