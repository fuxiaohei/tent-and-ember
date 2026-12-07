// Package render 是渲染层（TS src/game/render 对应）。
//
// 职责（P4 实现中）：
//   - 只读 internal/game 的 view() 快照重建渲染状态（AGENTS.md 2）；
//   - 场景/材质/交互：ADR-001 的动画 unlit 自建管线（group(2) 每 draw uniform：
//     model mat4 + tint），六效果（树摇/季节渐变等）；
//   - 相机与拾取。
//
// 文件落位（计划 §P4）：
//
//	camera.go  正交相机（TS render/cameraRig.ts 1:1：像素刻度 + 平移/旋转/缩放）——P4.1
//	scene.go   game.Scene 实现：相机已接线，各层 Set* 按 P4.2–P4.7 逐层接管——P4.1 起
//	host.go    宿主页：gpu.View 透明清屏 + 指针/滚轮输入（TS createHexGridScene 的画布半边）——P4.1
//
// 已定的渲染决策：自建顶点布局与 per-draw uniform 见 ADR-001；树/石/路/村民的参数化
// 套件装配见 ADR-003；换季双顶点色 + 线性中间目标混合透明层 + MSAA 4× 见 ADR-004
// （spike/season 是这些决策的可搬毛坯）。
package render
