# Tent & Ember（帐篷与篝火）· tiny-town-go

从一顶帐篷，到一座灯塔。Tent & Ember（帐篷与篝火）是 [tiny-town](../tiny-town)（TypeScript + three.js + SolidJS）的 NSGo 原生移植版，一套代码出 macOS / Windows / Linux / Web（v1），iOS/Android 为 v1.1 可选。

> TS 参考：`../tiny-town` 冻结在 **v0.4.8（rev `354c5b9`，2026-12-15 阶段边界；远端 tag 未推时以该发布提交为准）**；测试对拍语料的重生成见 P7B.9。

**状态：P0（Spike）完成——Go（有条件）决策见 [spike/REPORT.md](spike/REPORT.md)；P1 工程骨架完成；P2 模拟核心完成（P2.1 ECS → P2.6 对拍 12 场景零差异，P2 出口达成）；P3 资产烘焙完成（P3.1–P3.5，出口三条达成：全部模型可加载 / 三角面数 0 差异 / 静态帧评审——全量 5 组截图为 P4 出口；P3.1 建筑 + P3.2 树/石/路/田/村民/驴/车：90 个 GLB + 4 份索引，格式决策见 [ADR-002](docs/ADR-002-资产烘焙.md)、实例化资产见 [ADR-003](docs/ADR-003-实例化资产.md)；P3.3 换季方案：两份顶点色 + 一根 blend、透明层在线性中间目标里混合，Go/TS 截图对照 0.12%（G2 门限 2%），见 [ADR-004](docs/ADR-004-换季与透明层混合.md)；P3.4 音频烘焙：四季 16 小节无缝循环 + 16 条 SFX 烘成 WAV + loop/gain 元数据，环点衔接位级干净，见 [ADR-005](docs/ADR-005-音频烘焙.md)；P3.5 Go 加载器 + manifest：pkg/gltf 实证吃烘焙 GLB、99 条记录逐项对账（包围盒 0 容差精确）、audio manifest/WAV 校验同包，见 [ADR-006](docs/ADR-006-模型清单与加载器.md)）；P4 渲染进行中：**P4.1 渲染骨架完成**（gpu.View 透明清屏 / 正交相机 / 窗口缩放，相机与 TS 对拍同视角，见 [camera-anchors](testdata/golden/render/README.md)），余 P4.2–P4.9。** 任务、人日与质量门以 [tiny-town-迁移实施计划.md](../tiny-town-迁移实施计划.md) 为唯一事实来源；方向与依据见 [tiny-town-迁移NSGo-可行性评估.md](../tiny-town-迁移NSGo-可行性评估.md)（路线 B：烘焙资产 + 核心移植 + 渲染/UI 重写）。

## 品牌边界（v0.4.8）

展示名为 **Tent & Ember（帐篷与篝火）**；品牌色 `--brand-*`（`tokens.Brand*`）只用于启动页与品牌物料，页面底色 `#eaeaea` 与游戏内/地图渲染色不变。产品 Id `dev.tinytown.app`、存储键 `tiny-town/*`、存档路径/导出文件名、Go 模块 `tiny-town-go` 与仓库地址 `fuxiaohei/tiny-town` 仍沿用 `tiny-town`，不随展示名迁移。

## 远端与分支

- 远端与 TS 原仓库同址：`https://github.com/fuxiaohei/tiny-town.git`（`origin`）。
- **本项目只在 `nsgo` 分支上工作和推送**（远端 `main`/`dev` 是 TS 代码，互不相干）；本地分支即 `nsgo`，`git push` 默认推 `origin/nsgo`。

## 环境

- **Go 1.27.5+**（本机 go1.27.5 darwin/arm64；`go.mod` 要求 `go 1.27.5`）
- iOS/Android 出包另需 Xcode / NDK（v1 不做）
- 网络：首次 `go build` 需要拉取第三方依赖（golang.org/x/sys 等）

## 依赖固定与升级（双层锁版本）

| 层 | 内容 | 用途 |
| --- | --- | --- |
| `go.mod` | `github.com/nsgo-dev/game v0.5.4`、`github.com/nsgo-dev/nsgo v0.6.0` | 上游 starter 模板的**已验证组合**（[go.mod.tmpl](../repos/nsgo-game/template/template/go.mod.tmpl)），无 go.work 时的可复现基线 |
| `go.work` | `use ( . ../repos/nsgo-game ../repos/nsgo )` | 日常构建走本地固定克隆，不随上游漂移 |

本地克隆当前固定在（`../repos/`，只读参考）：

- `github.com/nsgo-dev/game` @ `e7037814fac71ea00fcc41890dd6e89a4c25d098`（2026-12-12，v0.5.4）
- `github.com/nsgo-dev/nsgo` @ `47d8f5b5b29c3214dbadea3cce437cf353d05f4c`（2026-12-10，v0.6.0）

**升级规则**：只在阶段边界（计划 §8 风险表）升级；换 commit 时同步更新 ①`../repos` 克隆 ②本 README 的 SHA ③`go.mod` 的 require 版本（以上游模板 `go.mod.tmpl` 的组合为准），并在提交信息里注明。

## 目录约定（计划 §2）

| 路径 | 内容 |
| --- | --- |
| `cmd/tiny-town` | 应用工程根：`main.go` 入口、`game.yaml`/`nsgo.yaml` 工程文件、`resources/`（nsgo 以含 `nsgo.yaml` 的目录为工程根并打包其 `resources/`） |
| `internal/game` | UI 接口层（对应 TS 的 `driver.ts`：view 快照 / 命令 / 事件 / step） |
| `internal/sim` | 模拟核心（`core`/`ecs`/`world` 逐函数移植，golden 对拍） |
| `internal/render` | 渲染层（NSGo GPU；渲染只读 `view()` 快照） |
| `internal/ui` | 原生 UI（启动页 / HUD / 弹窗） |
| `internal/audio` | 音频（烘焙 WAV 播放） |
| `internal/assets` | 资产加载与 manifest 校验 |
| `internal/simtest` | 测试基座：golden 读取、确定性时钟、命令脚本（场景 trace）、快照比较（P1.3） |
| `tools/export-gltf` | Node 烘焙导出脚本（复用 tiny-town 的 TS 模型代码） |
| `tools/season-ref` | 换季截图对照：用 tiny-town 自己的渲染出同一场景的 TS 参考图，并与 Go 截图逐像素比（P3.3） |
| `tools/bake-audio` | 音频烘焙：Playwright + Chrome `OfflineAudioContext` 把四季循环与 SFX 渲染成 WAV + `manifest.json`（P3.4） |
| `assets/` | 资产源（GLB、音频源、图标 `Icon.png` 1024²） |
| `cmd/tiny-town/resources/` | 运行时资产（打包进应用） |
| `testdata/golden` | 跨语言对拍基准（`models/` 模型层、`render/` 按季现算的颜色、`traces/` 场景） |
| `spike/` | P0 各 spike 与 P3.3 换季 spike（`spike/season`：可直接搬进 P4 的树批次 / 地面色板 / 换季状态机） |

## 常用命令

```sh
go build ./...        # 构建全部包
go vet ./...          # 静态检查
go test ./...         # 测试（P1 起有 golden 对拍）

node tools/export-gltf/export.mjs   # 烘焙全部模型到 cmd/tiny-town/resources/models + 对拍基准（P3.1–P3.3；需 ../tiny-town 冻结拷贝）

# 换季截图对照（P3.3）：Go 侧无头出图 → 与入库的 TS 参考图（spike/season/ref/）逐像素比
go test ./spike/season/ && python3 tools/season-ref/compare.py
# 实机 Metal：cd spike/season && go tool nsgo test -target macos
# 音频烘焙（P3.4）：四季循环 + SFX → cmd/tiny-town/resources/audio/（需系统 Chrome；确定性双跑差 ≤3e-5）
node tools/bake-audio/bake.mjs
node tools/bake-audio/bake.mjs --manifest-only   # 不渲染：按落盘 WAV 复核头部并重算 bytes/sha256

# 重生成 TS 参考图：node tools/season-ref/serve.mjs，浏览器打开 http://127.0.0.1:5199/season-ref.html

cd cmd/tiny-town
go tool nsgo dev      # NSGo 本机运行（热重载）
go tool nsgo build -target all -installers=false   # 四端出包到 dist/
go tool nsgo check -target all                     # 全目标 vet（CI 同款）

# game CLI 校验工程配置（-check 只读不改写；@v0.5.4 独立解析 game CLI 自身依赖）
GOWORK=off go run github.com/nsgo-dev/game/cmd/game@v0.5.4 project -check sync ./cmd/tiny-town
```

## CI（P1.2）

- `ci.yml`：push/PR 触发——`go vet`（ubuntu，兼 Linux 编译覆盖）、`go test`（ubuntu；仅截图/G2 真窗口项走 `-target` 另跑）、`go tool nsgo check -target all`（ubuntu）、web release 构建 + `game size` 体积预算（`benchmarks/web-budget.json`，P0.6 初拟 wasm gz ≤ 12MiB）；报告与 web 产物挂 artifact。
- `nightly-soak.yml`：**C4 soak 关门**——每晚 03:00（Asia/Shanghai）1h 无人值守跑 macOS 应用，门限「无崩溃 + RSS 增长 <10%」；`scripts/soak.sh` 可本地复用，`workflow_dispatch` 可手跑。
- CI 统一 `GOWORK=off` 走 go.mod 钉版（本地开发走 go.work 固定克隆，两套环境都以 `go build ./...` 验证过）。

## 提交规范（计划 §2）

`type: 描述`（如 `feat: 六边形地图生成移植` / `test: golden 对拍 30 天`）；PR 必须附 golden / 截图结果。
