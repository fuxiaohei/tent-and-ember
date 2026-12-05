## 变更

<!-- 一段话说清做了什么 -->

## 验证（计划 §2：PR 必须附 golden / 截图结果）

- [ ] `go build ./... && go vet ./... && go test ./...` 通过
- [ ] golden 对拍（P2 起）：`go test ./internal/sim/...`，附结果
- [ ] 渲染 / UI 变更附截图（对照 tiny-town 行为）
- [ ] 涉及 `cmd/tiny-town` 时：`go tool nsgo check -target all` 通过

## 约束自查（AGENTS.md 硬规则）

- [ ] 模拟层 1:1，未改规则/数值；golden 预期值未单侧修改
- [ ] 渲染/UI 只读 `view()` 快照，未绕过 `internal/game` 改模拟状态
- [ ] 未动 `go.mod`/`go.work` 依赖版本（阶段边界升级除外，注明原因）
- [ ] 未加玩法（v1 只做 parity）
