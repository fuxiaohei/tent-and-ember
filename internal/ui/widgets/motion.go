package widgets

// motion.go：CSS `animation: … infinite` 的 NSGo 画法（core.Motion 关键帧循环）。
//
// 对照 app.css 的 @keyframes（5.7-2）：动画值逐字取自 TS，绑定走
// `Style.Animated: m.Style()`。**Motion 建在长命作用域**——建在 Dynamic 子树里
// 的循环每次重建都从头播，永续动画会一顿一顿（CSS 元素常驻没有这个问题，
// 见 docs/nsgo-样式与CSS差异账本.md）。

import (
	"github.com/nsgo-dev/nsgo/core"
)

// LoopMotion 起一条永续关键帧循环（CSS animation: … infinite 同款语义）：
// reduced-motion 直落终帧（与 Motion.Play 同款降级）；限帧 30fps——呼吸/抡动
// 这类长命循环不该拉着合成器按屏刷率重绘（core.AtFrameRate 官方指引）。
// owner 走时自动停。
func LoopMotion(cx *core.Scope, m *core.Motion, spec core.MotionSpec) {
	reduced := core.Untracked(cx, cx.Env().ReduceMotion)
	run := cx.StartAnimation(core.AtFrameRate(m.Animation(spec, reduced), 30), nil)
	cx.Cleanup(run.Stop)
}
