# Tent & Ember（帐篷与篝火）· tiny-town-go

从一顶帐篷，到一座灯塔。Tent & Ember（帐篷与篝火）是 [tiny-town](../tiny-town)（TypeScript + three.js + SolidJS）的 NSGo 原生移植版，一套代码出 macOS / Windows / Linux / Web（v1），iOS/Android 为 v1.1 可选。

> TS 参考：`../tiny-town` 冻结在 **v0.4.16（rev `a6b4819`，2026-12-18 阶段边界，tag `v0.4.16` 已推）**；对拍语料 16 场景仍生成自 v0.4.8（`354c5b9`）行为面并全绿，P9.6 按 v0.4.16 重生成（`testdata/golden/traces/README.md`）。

**状态：P0–P7B、P8.1、P8.2、P8.3 完成（v0.4.8 parity 基线，**RC `0.1.0-rc.1`** 四端包已产出）**——P0 Spike 决策见 [spike/REPORT.md](spike/REPORT.md)；P1 工程骨架、P2 模拟核心、P3 资产烘焙、P4 渲染（G2 五组 + 换季门）、P5 UI/HUD、P6 音频/存档、P7 打包与 P7B（对齐 v0.4.8：拓土/新材产业链/工具架/路网与趋势/下雪/建城收尾/新 UI 与三槽/品牌 Tent & Ember）全部完成；P8.1 清单复核已签字，P8.2 已收口全部 P0/P1/P2 缺口（macOS plist 临时护栏、音频切季 crossfade/后台暂停+单测、DebugBar DEV 门控、新面板中文截图补全与 i18n 对差修正、文档清理）。当前资产 **137 records / 121 GLB / 313 nodes / 239083 tris · 音频 42 条**，对拍语料覆盖 14 既有场景 + AGE III 完整线（220 游戏日，建城收尾）+ 雪/趋势场景；跨语言对拍 `TestConformance` 16/16 零差。P8.3 RC 已完成：版本 `0.1.0-rc.1`、发布说明与回滚方案见 [RELEASE.md](RELEASE.md)（四端包在 `cmd/tiny-town/dist/releases/`，Web 回滚包保留在 `cmd/tiny-town/dist/rollback/0.1.0/`）；v0.4.8 parity 清单见 [docs/parity-v0.4.8.md](docs/parity-v0.4.8.md)。P8.4 并行/切换观察方案与工具已就绪：见 [docs/p8.4-parallel-rollout.md](docs/p8.4-parallel-rollout.md)（监控矩阵/巡检节奏/反馈分诊/旧 Web 保留一个版本周期/退出标准）、`scripts/verify-release.mjs` 自检与 `.github/ISSUE_TEMPLATE/bug_report.md` 反馈模板；真实线上观察窗口待发布执行并回填记录。**P9（追平 v0.4.16）已开工**：9.0 参考重钉 + 标识统一（D1=A，2026-12-18 拍板：存储键/存档目录/导出文件名/产品 Id/仓库随上游 `tent-and-ember`，旧键不迁移）已完成，9.1–9.6（core 规则/施工动画/地表水面/HUD 镇志/文案/语料重生成）待做。任务、人日与质量门以 [tiny-town-迁移实施计划.md](../tiny-town-迁移实施计划.md) 为唯一事实来源；方向见 [tiny-town-迁移NSGo-可行性评估.md](../tiny-town-迁移NSGo-可行性评估.md)。

## 品牌与标识边界（v0.4.8 起；P9.0 标识随 v0.4.16 统一）

展示名为 **Tent & Ember（帐篷与篝火）**；品牌色 `--brand-*`（`tokens.Brand*`）只用于启动页与品牌物料，页面底色 `#eaeaea` 与游戏内/地图渲染色不变。产品标识（P9.0 D1=A，2026-12-18 用户拍板跟随上游）：Id `dev.tent-and-ember.app`、存储键 `tent-and-ember/*`、存档目录 `tent-and-ember/`、导出文件名 `tent-and-ember-<槽>-<图>.json`、GitHub 仓库 `fuxiaohei/tent-and-ember`；旧 `tiny-town/*` 不再兼容、不做迁移（游戏未发布）。Go 模块 `tiny-town-go` 与日志前缀属内部标识不改。

## 远端与分支

- 远端（P9.0 起）：`https://github.com/fuxiaohei/tent-and-ember.git`（`origin`；旧名 `fuxiaohei/tiny-town` 已由 GitHub 重定向）。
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
| `RELEASE.md` | RC 发布说明、产物/校验和、已接受限制与回滚方案（保留 Web 版） |
| `docs/p8.4-parallel-rollout.md` | P8.4 并行运行/切换观察手册：旧 Web 保留一个版本周期、监控/反馈/退出标准 |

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
node ../../scripts/package-macos.mjs               # macOS 发布包（修补 NSGo v0.6.0 Info.plist & 未转义并重签/复验 plist，重打 dmg）

# game CLI 校验工程配置（-check 只读不改写；@v0.5.4 独立解析 game CLI 自身依赖）
GOWORK=off go run github.com/nsgo-dev/game/cmd/game@v0.5.4 project -check sync ./cmd/tiny-town
```

## CI（P1.2）

- `ci.yml`：push/PR 触发——`go vet`（ubuntu，兼 Linux 编译覆盖）、`go test`（ubuntu；仅截图/G2 真窗口项走 `-target` 另跑）、`go tool nsgo check -target all`（ubuntu）、web release 构建 + `game size` 体积预算（`benchmarks/web-budget.json`，P0.6 初拟 wasm gz ≤ 12MiB）；报告与 web 产物挂 artifact。
- `nightly-soak.yml`：**C4 soak 关门**——每晚 03:00（Asia/Shanghai）1h 无人值守跑 macOS 应用，门限「无崩溃 + RSS 增长 <10%」；`scripts/soak.sh` 可本地复用，`workflow_dispatch` 可手跑。
- CI 统一 `GOWORK=off` 走 go.mod 钉版（本地开发走 go.work 固定克隆，两套环境都以 `go build ./...` 验证过）。

## 提交规范（计划 §2）

`type: 描述`（如 `feat: 六边形地图生成移植` / `test: golden 对拍 30 天`）；PR 必须附 golden / 截图结果。
