package main

// startpage_test.go：启动页视觉验证（#看得到才算数）——四态截图
// （引导 / New Game 配置区 / 名字空提示 / Load 面板）+ 开局流
// （点开始 → loading 揭幕 → 游戏子树），写 out/start-*.png 肉眼对照 TS 页面。
//
// 跑法（真窗口才有像素；headless 自动跳过；必须在链接平台的 app main 包里跑）：
//
//	go tool nsgo test -target macos -run TestStartPageFlow ./cmd/tiny-town

import (
	"image/png"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/assets/fonts"
	"tiny-town-go/internal/ui/i18n"
	"tiny-town-go/internal/ui/start"
)

func shotPage(t *testing.T, app *nsgotest.App, name string) {
	t.Helper()
	// 截图走 TINY_TOWN_SHOTS=1 门控（AGENTS 测试口径）：Capture 在 headless
	// 没像素、会 Skip 整个测试；截图归 `nsgo test -target` 实机跑。
	if os.Getenv("TINY_TOWN_SHOTS") == "" {
		return
	}
	app.Settle()
	img := app.Capture()
	if img == nil {
		t.Fatal("Capture 返回 nil")
	}
	if err := os.MkdirAll(shotsDir(), 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(shotsDir(), name)
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatalf("写图：%v", err)
	}
	t.Logf("截图：%s", path)
}

// shotsDir 是截图输出目录（源码旁的 out/）：target 跑的进程 CWD 不在仓库，
// 用 runtime.Caller 定位。
func shotsDir() string {
	_, file, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(file), "out")
}

func TestStartPageFlow(t *testing.T) {
	if err := nsgotest.RegisterFont(fonts.Baloo2); err != nil {
		t.Fatalf("注册字体：%v", err)
	}
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		i18n.Bind(cx)
		return core.View{
			TestID: "start-root",
			Style: core.Style{
				FlexGrow:   1,
				Position:   core.Relative,
				Background: core.RGB(0xeaeaea),
			},
			Children: []core.Node{start.Page(cx, nil, start.Hooks{
				Build: func(cx *core.Scope, round start.Round, _ start.GameHooks) core.Node {
					return core.View{
						TestID:   "game-placeholder",
						Style:    core.Style{AlignItems: core.AlignCenter, JustifyContent: core.JustifyCenter},
						Children: []core.Node{core.Text{Content: "game: " + round.Name}},
					}
				},
				Settled: func() bool { return true },
			})},
		}
	}, nsgotest.Size(1440, 900))

	// ① 引导态（右栏引导句；桌面 1440 + 窄窗 800 各一张）
	shotPage(t, app, "start-guide.png")
	app.Resize(800, 800)
	shotPage(t, app, "start-guide-800.png")
	app.Resize(1440, 900)

	// ② New Game 配置区（种子行 / 地形四选 / minimap / 名字 / 开始）
	app.Press("id:start-new-card")
	shotPage(t, app, "start-new.png")

	// ③ 名字为空点开始：红字提示（名字先清空）
	app.Clear("id:start-name-input")
	app.Press("id:start-go")
	shotPage(t, app, "start-name-error.png")

	// ④ Load 面板（三槽 + 载入本地；无存档 = 空槽置灰）
	app.Press("id:start-load-card")
	shotPage(t, app, "start-load.png")

	// ⑤ 填名字点开始 → loading 揭幕 → 游戏子树
	app.Press("id:start-new-card")
	app.Clear("id:start-name-input")
	app.Type("id:start-name-input", "Test Hollow")
	app.Press("id:start-go")
	app.WaitFor("id:start-loading", 3*time.Second)
	shotPage(t, app, "start-loading.png")
	// 揭幕链走图时钟：步进 33ms × 50 ≈ 1.65s（≥ 最小 1 秒 + 收尾 180ms）
	for i := 0; i < 50; i++ {
		app.Clock.Advance(33 * time.Millisecond)
		app.Settle()
	}
	app.WaitForGone("id:start-loading", 3*time.Second)
	shotPage(t, app, "start-ingame.png")

	for _, s := range app.Texts() {
		t.Logf("文本：%q", s)
	}
}

// TestMain 是 nsgotest 的 TestMain 接线（target 跑必须；见 nsgotest.Main）。
func TestMain(m *testing.M) { nsgotest.Main(m) }
