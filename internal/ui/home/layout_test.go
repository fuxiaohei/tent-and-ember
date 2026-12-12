package home

// layout_test.go：布局盒护栏（P5.4 实机「提示胶囊字面被削」）。
//
// 教训：CJK 字面 ≈1.4× 字号（PingFang 回退），行盒不够高就裁字面；
// 「固定高按钮的字完好、自适应高的文本被削」就是这个族。这里直接断言
// 布局结果——文本盒高 ≥ 1.4×字号，且胶囊盒不矮于文本盒。

import (
	"testing"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"

	"tiny-town-go/internal/game"
	"tiny-town-go/internal/sim"
)

// TestBuildHintTextBoxFits：放置提示的文本盒必须装得下字面。
func TestBuildHintTextBoxFits(t *testing.T) {
	app := nsgotest.Start(t, func(cx *core.Scope) core.Node {
		hud := NewHud(cx)
		hud.SetDockState(DockState{Placing: "base-camp"}) // 放置态：提示胶囊在
		hudView := hud.View(cx, HudData{Name: "t"}, Volatiles{
			Clock: func() sim.GameClock { return sim.GameClock{Hours: 8} },
			Zoom:  func() float64 { return 1 },
			Stats: func() *game.SceneStats { return nil },
		}, HudActions{})
		return core.View{
			Style:    core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)},
			Children: []core.Node{hudView, hud.Dock(HudActions{})},
		}
	}, nsgotest.Size(1440, 900))
	app.Settle()

	capsule := app.Find("id:hud-build-hint")
	if capsule == nil {
		t.Fatal("提示胶囊没找到（放置态应显示）")
	}
	if len(capsule.Children) == 0 {
		t.Fatal("提示胶囊没有子节点")
	}
	text := capsule.Children[0]
	// 15pt × 1.4 = CJK 字面上限
	if text.Frame.Size.Height < 21 {
		t.Errorf("提示文本盒高 %vpt < 21pt（15×1.4）：实机会削字面底", text.Frame.Size.Height)
	}
	if capsule.Frame.Size.Height < text.Frame.Size.Height {
		t.Errorf("胶囊高 %vpt 比文本盒 %vpt 还矮（照样裁）", capsule.Frame.Size.Height, text.Frame.Size.Height)
	}
}
