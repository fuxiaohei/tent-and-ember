package main

// P3.3 spike 界面：白底 + gpu.View。截图由 season_test.go 落盘（无头读 GPU 面、实机抓
// 「窗口合成图裁到视图区域」，覆盖其上的内容会被拍进去），所以视图上**不盖任何文字**。
//
// Root 外套 core.Catch：树套件缺失 / 颜色长度错 / 色板缺键的 panic 会被图运行时回收后
// raise，无 Catch 且宿主没配 Report 时是**静默丢弃**（坏帧黑屏无痕）——这里接住并记日志。

import (
	"fmt"
	"log"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/gpu"
)

var lastSeasonRenderer *seasonRenderer

func fill() core.Style {
	return core.Style{Position: core.Absolute, Top: core.Pt(0), Right: core.Pt(0), Bottom: core.Pt(0), Left: core.Pt(0)}
}

// Root 构建换季 spike 界面。renderer 在这里建（测试同步取 lastSeasonRenderer），
// Catch 只包渲染树——OnReady/OnFrame 里被回收的 panic 会 raise 到这个 Catch。
func Root(cx *core.Scope) core.Node {
	r := &seasonRenderer{}
	lastSeasonRenderer = r
	return core.Catch{
		Try: func(cx *core.Scope) core.Node { return scene(cx, r) },
		Fallback: func(_ *core.Scope, err error, _ func()) core.Node {
			log.Printf("tiny-town/spike-season: panic 被捕获：%v", err)
			return core.View{
				TestID: "season-root",
				Style:  core.Style{FlexGrow: 1, Background: core.RGB(0xffffff)},
				Children: []core.Node{
					core.Text{Content: fmt.Sprintf("spike panic: %v", err)},
				},
			}
		},
	}
}

func scene(cx *core.Scope, r *seasonRenderer) core.Node {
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
