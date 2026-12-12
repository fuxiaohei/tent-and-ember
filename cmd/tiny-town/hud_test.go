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
		return ui.Root(ui.Config{Title: "Tiny Town HUD", Version: "test"})(cx)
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
	app.WaitFor("id:hud-time", 3*time.Second)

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

	// —— 存档按钮落盘（SaveFlash 反馈）——
	app.Press("id:hud-save")
	app.Settle()
	if _, err := os.Stat(filepath.Join(os.Getenv("TINY_TOWN_SAVE_DIR"), "save-manual.json")); err != nil {
		t.Fatalf("手动存档没落盘：%v", err)
	}

	// —— 视角模式切换 + 全景目检 ——
	app.Press("id:hud-mode-rotate")
	app.Settle()
	shotPage(t, app, "hud-overview.png")

	for _, s := range app.Texts() {
		t.Logf("文本：%q", s)
	}
}
