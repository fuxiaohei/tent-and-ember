// Package render 是渲染层（TS src/game/render 对应）。
//
// 职责（P4 起实现）：
//   - 只读 internal/game 的 view() 快照重建渲染状态（AGENTS.md 2）；
//   - 场景/材质/交互：ADR-001 的 swayMesh 自建管线（group(2) 每 draw uniform：
//     model mat4 + tint），六效果（树摇/季节渐变等）；
//   - 相机与拾取。
package render
