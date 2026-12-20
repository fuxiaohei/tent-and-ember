# Tent & Ember（帐篷与篝火）— Go 移植版

[English](./README.md) | 简体中文

**从一顶帐篷，到一座灯塔。**

在湖边选一块空地，搭起第一顶帐篷。砍树、采石、钓鱼、种莓果；篝火亮起来，推车沿着土路一趟趟把收成运回营地。
人白天出门干活，天黑回家，商队春天来、秋天走。一个从帐篷开始的小镇，就这样慢慢长起来。

> 本仓是 [tiny-town](https://github.com/fuxiaohei/tent-and-ember)（TypeScript）的 **Go 移植**（NSGo 框架），
> 参考口径 v0.4.16（rev `a6b4819`）。仿真 1:1 移植，存档/轨迹与 TS 版对账（TestConformance）。

## 构建与测试

```bash
go build ./...        # 全量构建
go vet ./...          # 静态检查
go test ./... -count=1  # 全量回归（render 包较慢，可 -timeout 15m）
```

桌面打包（macOS）：

```bash
go tool nsgo build -target macos ./cmd/tiny-town
```

## 目录

| 目录 | 内容 |
| --- | --- |
| `internal/sim` | 仿真层（core/world 1:1，goldens 对拍） |
| `internal/render` | 3D 场景（NSGo render3d + WGSL 材质） |
| `internal/game` | 驱动与存档（导出/自动存档） |
| `internal/ui` | HUD/启动页（NSGo 声明式 UI） |
| `cmd/tiny-town` | 应用入口与资源 |
| `testdata/golden` | 对拍基准（TS 真值） |

## 许可

Apache-2.0（与上游同）。
