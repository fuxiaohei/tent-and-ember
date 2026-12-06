package main

// P3.3 spike 界面：白底 + gpu.View。截图由 season_test.go 落盘（无头读 GPU 面、实机抓整扇窗口），
// 所以视图上**不盖任何文字**——实机截图会把盖着的东西一起拍进去。

import (
	"log"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"
)

var lastSeasonRenderer *seasonRenderer

func fill() core.Style {
	return core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)}
}

// Root 构建换季 spike 界面。
func Root(cx *core.Scope) core.Node {
	r := &seasonRenderer{}
	lastSeasonRenderer = r
	return core.View{
		TestID: "season-root",
		Style:  core.Style{FlexGrow: 1, Background: core.RGB(0xffffff), Overflow: core.Hidden},
		Children: []core.Node{
			gpu.View(cx, gpu.ViewProps{
				TestID:          "season-gpu",
				DepthFormat:     gpu.FormatDepth24Plus,
				RetainResources: true,
				Style:           fill(),
				OnReady: func(dev *gpu.Device) {
					if err := r.setup(cx, dev); err != nil {
						r.setupErr = err
						log.Printf("tiny-town/spike-season: 3D 起不来：%v", err)
						return
					}
					log.Printf("tiny-town/spike-season: 中间目标格式 %s", r.HDRSupportName())
				},
				OnFrame: func(frame *gpu.Frame) {
					if err := r.draw(frame); err != nil {
						if r.setupErr == nil {
							r.setupErr = err
						}
						log.Printf("tiny-town/spike-season: 3D 停止绘制：%v", err)
					}
				},
				OnError: func(err gpu.Error) { log.Printf("tiny-town/spike-season: GPU 错误：%v", err) },
			}),
		},
	}
}
