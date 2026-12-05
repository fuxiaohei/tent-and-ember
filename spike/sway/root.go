package main

// P0.4 spike 界面：品红底（透明判据复用）+ gpu.View + 左右标注（哪半是哪个方案）+ 状态条。

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"
)

const magenta = 0xff00ff

var lastSwayRenderer *swayRenderer

func fill() core.Style {
	return core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)}
}

func overlayText(content string, top, left core.Length) core.Node {
	return core.Text{
		Content: content,
		Style: core.Style{
			Position: core.Absolute, Top: top, Left: left,
			Background: core.RGBA(0x000000, 0.55), Color: core.RGB(0xffffff), FontSize: 13,
		},
	}
}

// Root 构建 P0.4 对比界面。
func Root(cx *core.Scope) core.Node {
	status := core.NewSignal(cx, "sway: waiting for GPU…")
	hud := core.NewSignal(cx, "")
	r := &swayRenderer{
		status: func(msg string) { status.Set(msg) },
		report: func(fps float64, frames int) {
			hud.Set(fmt.Sprintf("%.0f fps · frame %d · 中间盒子靠 model matrix 行走", fps, frames))
		},
	}
	lastSwayRenderer = r
	return core.View{
		TestID: "sway-root",
		Style:  core.Style{FlexGrow: 1, Background: core.RGB(magenta), Overflow: core.Hidden},
		Children: []core.Node{
			gpu.View(cx, gpu.ViewProps{
				TestID:          "sway-gpu",
				DepthFormat:     gpu.FormatDepth24Plus,
				RetainResources: true,
				Style:           fill(),
				OnReady: func(dev *gpu.Device) {
					if err := r.setup(cx, dev); err != nil {
						status.Set(fmt.Sprintf("3D 起不来：%v", err))
						return
					}
					status.Set("")
				},
				OnFrame: func(frame *gpu.Frame) {
					if err := r.draw(frame); err != nil {
						status.Set(fmt.Sprintf("3D 停止绘制：%v", err))
					}
				},
				OnError: func(err gpu.Error) { status.Set(fmt.Sprintf("GPU 错误：%v", err)) },
			}),
			overlayText("← A 近似（高度推柔度 + hash 相位）", core.Pt(44), core.Pt(10)),
			overlayText("B 自定义属性（flex/phase/amp/rate + 双色）→", core.Pt(44), core.Pt(560)),
			core.Text{
				TestID: "sway-hud",
				ContentFunc: func() string {
					if s := status.Get(); s != "" {
						return s
					}
					return hud.Get()
				},
				Style: core.Style{
					Position: core.Absolute, Top: core.Pt(10), Left: core.Pt(10),
					Background: core.RGBA(0x000000, 0.55), Color: core.RGB(0xffffff), FontSize: 13,
				},
			},
		},
	}
}
