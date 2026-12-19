# golden 夹具

`golden.json` 原样拷贝自 TS 参考实现 [`test/fixtures/golden.json`](../../../tiny-town/test/fixtures/golden.json)
（来源 TS v0.4.8 发布提交 `354c5b9`，2026-12-15；P9.0 起参考为 v0.4.16 `a6b4819`、golden 行为面仍属 v0.4.8，P9.6 换代；`maps` 保留标准档 3 张，`propsHash` 已按 v0.4.8 rocks 调参更新；`random`/`time`/`villagers` 与 TS 同文件一致）。

- 生成方：TS `scripts/collect.ts` 的 `collectGolden()`（`npm run params` 落盘）；
- 覆盖：PRNG 语义（random）、时间换算（time）、世界生成（maps）、村民名单（villagers）；
- **不得单侧修改**（AGENTS.md 硬规则 1）：要改必须 TS 侧重新导出后整文件替换，并更新本 README 的 commit。
- 读取方：`internal/simtest.LoadGolden`；P2 起 `internal/sim` 的 conformance 测试逐项对拍。
