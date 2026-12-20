package main

// photo_test.go：照片模式浮条的显隐 + 指针语义回归（U5 依赖升级回归）。
// 背景：photobar 原先是 Dynamic 整条返回，满宽 Left/Right 0 的 PointerEventsNone
// 在 Dynamic 子树里不生效（差异账本第 27 条），照片模式时底部整条会吃掉画布点击。
// 现在改为静态壳 + Dynamic 按钮组：壳的 PointerEventsNone 必须真 apply 到 props。

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"

	"tiny-town-go/internal/game"
)

func TestPhotoBarToggleAndPointer(t *testing.T) {
	app := startGameApp(t, game.NullSceneFactory)

	// toast 静态壳的 PointerEventsNone 同样要落到 props（同族回归）
	if got := app.FindMounted("id:hud-toast").Props.PointerEvents; got != core.PointerEventsNone {
		t.Fatalf("hud-toast PointerEvents = %v，want none", got)
	}
	if app.Exists("id:hud-photo-bar") {
		t.Fatalf("非照片模式不该显示浮条")
	}

	// —— 进照片模式：浮条出现且满宽壳的指针穿透 ——
	app.Press("id:hud-photo")
	app.WaitFor("id:hud-photo-bar", 3*time.Second)
	bar := app.Find("id:hud-photo-bar")
	// 壳自身 PointerEventsNone，但内部按钮组显式 On → 引擎解析成 box-none
	//（只有子按钮吃点击，满宽壳本身/空白处不吃）。旧的 Dynamic 整条返回在
	// 原生端停在 Auto，整条吃点击。
	if got := bar.Props.PointerEvents; got != core.PointerEventsBoxNone {
		t.Fatalf("hud-photo-bar PointerEvents = %v，want box-none（壳不吃点击、仅按钮可点）", got)
	}
	if bar.Frame.Size.Width < 1000 {
		t.Fatalf("hud-photo-bar 不是满宽壳：width=%v", bar.Frame.Size.Width)
	}
	// 按钮组仍在，且退出钮可点
	app.Press("id:photo-exit")
	app.WaitForGone("id:hud-photo-bar", 3*time.Second)
	app.WaitFor("id:hud-timecard", 3*time.Second)

	// —— Esc 退出同样生效 ——
	app.Press("id:hud-photo")
	app.WaitFor("id:hud-photo-bar", 3*time.Second)
	app.Key("Escape")
	app.WaitForGone("id:hud-photo-bar", 3*time.Second)
	app.WaitFor("id:hud-timecard", 3*time.Second)
}
