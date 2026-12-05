// Package sim 是模拟核心（TS src/game/core、src/ecs、src/game/world 对应）。
//
// 职责（P2 起实现，见计划 §P2）：
//   - ECS（World/组件/命令缓冲/有序 schedule/快照）：internal/sim/ecs；
//   - 六边形地图与规则：internal/sim/hex、internal/sim/rules；
//   - 世界状态推进：internal/sim/world。
//
// 硬规则（AGENTS.md 1）：与 TS 行为 1:1，不改规则、不改数值；
// golden 预期值（testdata/golden）不得单侧修改。
package sim
