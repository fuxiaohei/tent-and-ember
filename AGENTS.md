# AGENTS

给在本仓库工作的编码 Agent / 协作者的约定。

## 事实来源

- 任务、人日、阶段与质量门：[tiny-town-迁移实施计划.md](../tiny-town-迁移实施计划.md)（唯一事实来源；完成项记入其「进展记录」）。
- 迁移依据与路线判断：[tiny-town-迁移NSGo-可行性评估.md](../tiny-town-迁移NSGo-可行性评估.md)。
- NSGo 能力与平台缺口：[NSGo-调研报告.md](../NSGo-调研报告.md)。
- TS 参考实现：[../tiny-town](../tiny-town)（**只读**，golden/截图/行为的对照基准）。

## 硬规则

1. **模拟层 1:1 移植**：`internal/sim` 与 TS 行为一致，不改规则、不改数值。golden 预期值不得单侧修改；要改必须 TS 侧同步并重新导出 `test/fixtures/golden.json`。
2. **渲染只读 `view()` 快照**：`internal/render`、`internal/ui` 不得绕过 `internal/game` 的快照接口直接改模拟状态。
3. **依赖不升级**：`go.mod` / `go.work` 的 nsgo 版本只在阶段边界动，规则见 README「依赖固定与升级」。
4. **不加玩法**：v1 只做 parity（计划 §0「明确不做」）。
5. 提交格式 `type: 描述`；PR 附 golden / 截图结果。

## 构建与测试

```sh
go build ./... && go vet ./... && go test ./...
```

Go 1.27.4+。改动 `internal/sim` 后必须跑全量 golden 对拍（P2 起 `go test ./internal/sim/...`）。
