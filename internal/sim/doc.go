// Package sim 是 tiny-town 模拟核心的 1:1 Go 移植（TS src/game/core、src/ecs、
// src/game/world；读取版本见提交信息）。
//
// # 包结构（与 TS 模块的映射）
//
// TS 的 core/* 与 core/hex/* 存在**循环 import**（balance↔trees、
// construction↔specimens 等），Go 不允许包循环，故全部收进一个包、
// **文件名 1:1 镜像 TS 模块名**（coords.go ↔ hex/coords.ts、balance.go ↔
// balance.ts …），逐文件可对照。ECS 是叶子包，独立在 internal/sim/ecs。
//
//   - random.go/mapname.go/coords.go/grid.go/mapshape.go/terrain*.go/
//     trees.go/rocks.go/props.go/fish.go/tiles.go：世界生成（P2.2 核心，
//     golden 地图对拍通过）；
//   - balance.go：数值表（P2.3 的 balance 提前整表移植，hex 依赖它）；
//   - jscompat.go：JS 语义兼容层（Math.imul/>>>、Math.round 半数向 +∞、
//     Set/Map 插入序、稳定排序）——精确性命门，改动需重跑 golden。
//
// # 精确性纪律（AGENTS.md 硬规则 1）
//
//   - 32 位整数运算（imul/xor/shift）逐运算对齐，随机流分域（salt）与调用
//     顺序即语义，禁止重排；
//   - JS Array.sort 稳定 → slices.SortStableFunc；Set/Map 迭代按插入序 →
//     ordSet/ordMap；
//   - 浮点表达式顺序照抄（IEEE 同序同值）；Math.* 超越函数允许 ≤1ulp 差异
//     （golden 哈希入参已 round4 收口）。
//
// golden 对拍入口：internal/sim/golden_map_test.go（对 testdata/golden/）。
package sim
