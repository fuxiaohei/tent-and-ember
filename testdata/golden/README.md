# golden 夹具

`golden.json` 原样拷贝自 TS 参考实现 [`test/fixtures/golden.json`](../../../tiny-town/test/fixtures/golden.json)
（来源 commit `0b76844`，2026-12-05）。

- 生成方：TS `scripts/collect.ts` 的 `collectGolden()`（`npm run params` 落盘）；
- 覆盖：PRNG 语义（random）、时间换算（time）、世界生成（maps）、村民名单（villagers）；
- **不得单侧修改**（AGENTS.md 硬规则 1）：要改必须 TS 侧重新导出后整文件替换，并更新本 README 的 commit。
- 读取方：`internal/simtest.LoadGolden`；P2 起 `internal/sim` 的 conformance 测试逐项对拍。
