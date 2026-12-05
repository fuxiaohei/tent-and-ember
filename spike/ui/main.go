// Command ui 是 P0.5 的 UI 可行性 spike（§9 判据 4/5）：
//
//   - Baloo 2 字体注册（RegisterFont）+ 中文 fallback + 不同字重
//   - SVG 图标（tiny-town icons.tsx 的 IconPan，core.ParseSVG + DrawSVGIn）
//   - 原生 HUD 面板、hover tooltip、modal 对话框、滚动列表
//
// 运行：go tool nsgo dev ./spike/ui；验证：go test ./spike/ui -run Ui
package main

import "github.com/nsgo-dev/nsgo"

func main() {
	nsgo.Run(Root, nsgo.WindowSize(1100, 720))
}
