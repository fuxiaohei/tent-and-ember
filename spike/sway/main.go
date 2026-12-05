// Command sway 是 P0.4 的树摆/逐物体变换对比 spike（ADR-001 的两个实验版本）：
//
//   - 方案 A（近似）：标准 ColoredVertexLayout + 「高度推柔度 + 世界坐标 hash 相位」
//   - 方案 B（自定义属性）：扩展顶点布局（color/colorNext + swayFlex/Phase/Amp/Rate），
//     位移公式 1:1 对齐 tiny-town 的 treeMaterial
//   - 两者都用 group(2) 的 per-draw uniform（model matrix + tint）画一个绕圈行走的
//     「村民」盒子 —— 回答「逐物体动画：自建管线 vs CPU 重烤」
//
// 运行：go tool nsgo dev ./spike/sway；对比截图由 sway_test.go 落盘。
package main

import "github.com/nsgo-dev/nsgo"

func main() {
	nsgo.Run(Root, nsgo.WindowSize(1280, 800))
}
