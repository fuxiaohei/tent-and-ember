// Command tiny-town 是 tiny-town 的 NSGo 移植（路线 B）应用入口（P1.1 工程骨架）。
//
// 分层（见 AGENTS.md 硬规则 2）：
//
//	cmd/tiny-town  装配与工程文件（game.yaml/nsgo.yaml）
//	internal/game  UI 接口层（TS driver.ts 对应）：view() 快照与命令入口
//	internal/sim   模拟核心（TS core/ecs/world 对应）：1:1 移植，golden 对拍对象
//	internal/render 渲染层：只读 view() 快照重建渲染状态
//	internal/ui    NSGo 界面层（TS src/ui、src/pages 对应）
//	internal/audio 音频（P6）
//	internal/assets 资产清单与装载（P3）
package main

import (
	"tiny-town-go/internal/ui"

	"github.com/nsgo-dev/nsgo"
)

func main() {
	nsgo.Run(ui.Root(ui.Config{Title: Project.Title(), Version: Project.AppVersion}),
		nsgo.WindowSize(Project.WindowSize()),
		nsgo.WindowConstraints(Project.WindowConstraints()),
		nsgo.Appearance(Project.Appearance()),
		nsgo.WindowTitleBar(Project.TitleBar(), 0),
	)
}
