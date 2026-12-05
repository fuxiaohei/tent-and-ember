// Package simtest 是模拟层的测试基座（P1.3，计划 §P1.3）：golden 读取、
// 确定性时钟、命令脚本、快照比较。P2 起的 golden 对拍（internal/sim/*_test.go）
// 与 P2.6 的场景 trace 全部走这里，不再各自手写比对。
//
// # 精度规则（计划 §P2）
//
//   - 整数 / 枚举（含 json.Number 整数值）：必须完全相等；
//   - 浮点：容差 1e-6（|a-b| ≤ 1e-6 × max(1, |a|, |b|)）；
//   - 字符串 / 布尔 / null / 键集合 / 数组长度：完全一致。
//
// # 场景 trace 格式（计划 §P2.6，P2.6 起由 TS 侧 scripts/collect.ts 扩展产出）
//
//	{
//	  "name": "seed-42-30days",
//	  "seed": 42,
//	  "steps": 1800,
//	  "commands": [{"at": 120, "kind": "place", "building": "lumber-camp", "tile": [3, 4]}],
//	  "checkpoints": [
//	    {"step": 0,   "state": {"tiles": [[...]], "resources": {...}}},
//	    {"step": 600, "state": {...}}
//	  ]
//	}
//
// 命令是扁平对象：`at`（注入步）+ `kind`（命令名）+ 其余字段即参数（Args）。
// 重放语义见 Run。
package simtest
