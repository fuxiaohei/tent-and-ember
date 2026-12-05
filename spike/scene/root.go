package main

// Root 是 spike 的界面：品红底色的窗口（透明判据的底色）+ 全屏 gpu.View + 左上角状态条。
// 状态条显示实时帧率与 mesh/三角形统计，stderr 每 2 秒同步一行。

import (
	"fmt"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"
)

// magenta 是窗口底色：gpu.View 清屏 alpha 0 时它应从未画到的区域透出（判据 1）。
const magenta = 0xff00ff

// lastRenderer 是 Root 最近一次构造的 renderer，供无头测试取用帧统计。
var lastRenderer *renderer

func fill() core.Style {
	return core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)}
}

// Root 构建 spike 界面。返回的 node 可直接交给 nsgo.Run 或 nsgotest.Start。
func Root(cx *core.Scope) core.Node {
	status := core.NewSignal(cx, "spike: waiting for GPU…")
	hud := core.NewSignal(cx, "")
	r := &renderer{
		status: func(msg string) { status.Set(msg) },
		report: func(fps float64, frames, meshes, tris int) {
			hud.Set(fmt.Sprintf("%.0f fps · %d meshes · %d tris · frame %d", fps, meshes, tris, frames))
		},
	}
	lastRenderer = r
	return core.View{
		TestID: "spike-root",
		Style:  core.Style{FlexGrow: 1, Background: core.RGB(magenta), Overflow: core.Hidden},
		Children: []core.Node{
			gpu.View(cx, gpu.ViewProps{
				TestID:          "spike-gpu",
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
				OnError: func(err gpu.Error) {
					status.Set(fmt.Sprintf("GPU 错误：%v", err))
				},
			}),
			core.Text{
				TestID: "spike-hud",
				ContentFunc: func() string {
					if s := status.Get(); s != "" {
						return s
					}
					return hud.Get()
				},
				Style: core.Style{
					Position: core.Absolute, Top: core.Pt(10), Left: core.Pt(10),
					Background: core.RGBA(0x000000, 0.55), Color: core.RGB(0xffffff),
					FontSize: 13,
				},
			},
		},
	}
}
