// Package ui 是 tiny-town 的 NSGo 界面层（TS src/ui、src/pages 对应）。
//
// 硬规则（AGENTS.md 2）：只读 internal/game 的 view() 快照渲染，
// 不直接改模拟状态。P5 交付启动页/HUD/弹窗；当前是 P1.1 的空场景壳。
package ui

import (
	"tiny-town-go/assets/fonts"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/desktop"
)

// Config 是应用壳的身份信息，由 cmd/tiny-town 从 game.yaml 传入。
type Config struct {
	Title   string
	Version string
}

// firstFrameBackground 与 nsgo.yaml 的 launch_screen 一致（同 TS --page-bg #eaeaea），
// 冷启动首帧不闪色。
const firstFrameBackground = 0xeaeaea

// baloo 是 Baloo 2 文本样式（缺中文字符时回退系统 CJK 字体）。
// 行高 1 + 自适应高度文本盒：避开 P0.5 发现的混排行高陷阱（见 AGENTS.md UI 经验 1）。
func baloo(size core.Points, weight core.FontWeight, color core.Color) core.Style {
	return core.Style{FontFamily: "Baloo 2", FontSize: size, FontWeight: weight, Color: color, LineHeightMultiple: 1}
}

// Root 返回应用根节点：P1.1 空场景壳（底色 + 标题/版本），P4/P5 替换为真实场景与 HUD。
func Root(cfg Config) func(cx *core.Scope) core.Node {
	return func(cx *core.Scope) core.Node {
		desktop.SetTitle(cx, cfg.Title)
		_ = cx.RegisterFont(fonts.Baloo2)
		return core.View{
			TestID: "app-root",
			Style: core.Style{
				FlexGrow:       1,
				Direction:      core.Column,
				AlignItems:     core.AlignCenter,
				JustifyContent: core.JustifyCenter,
				Gap:            8,
				Background:     core.RGB(firstFrameBackground),
			},
			Children: []core.Node{
				core.Text{TestID: "app-title", Content: cfg.Title,
					Style: baloo(30, core.FontWeightBold, core.RGB(0x1b2433))},
				core.Text{TestID: "app-version", Content: "v" + cfg.Version + " · 工程骨架 · 空场景",
					Style: baloo(13, core.FontWeightNormal, core.RGB(0x6b7280))},
			},
		}
	}
}
