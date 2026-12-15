# assets/ 资源约定（P1.4）

源资产（本目录）与运行时资产（`cmd/tiny-town/resources/`）的边界、命名与许可规则。
新增/改动资产前先读这一篇；P3 烘焙细节由 ADR-002 补充，不与本文冲突。

## 源 vs 运行时（硬边界）

| | `assets/`（源） | `cmd/tiny-town/resources/`（运行时） |
| --- | --- | --- |
| 是什么 | 可编辑、可再生成的源：字体、图标、模型导出源、音频源、烘焙参数 | 运行时经 `core.Scope.ReadAsset` 读取的文件 |
| 谁写入 | 人（拷贝自 TS 参考仓 / 下载 / 自绘） | **只由烘焙/拷贝脚本产出，手改会被覆盖** |
| 如何打包 | 不直接打包（`assets/fonts` 经 Go embed 进二进制，见下） | `nsgo build` 打进各端产物（macOS .app 的 Resources、Web 的 resources/ 等） |

**流水线单向**：`assets/`（源）→ `tools/` 烘焙 → `cmd/tiny-town/resources/`（运行时）。
禁止反向修改（改 resources/ 不是改源头，会被下次烘焙覆盖）。

> 为什么没有 `assets/baked/`：nsgo 只打包工程根的 `resources/`，烘焙产物若两处落盘
> 就是二进制双份。烘焙直接产出到 `resources/`，git 里的产物即交付物（计划 §2/附录 A 已按此订正）。

**字体例外**：`assets/fonts/` 是 Go embed 包（`cx.RegisterFont` 只收 TTF/OTF 字节，
P0.5 实证的通路），不走 `resources/`。

## 目录与命名

- **文件名**：小写字母、数字、连字符（kebab-case），扩展名小写：`lumber-camp.glb`、`rain.wav`。
  变体用后缀区分：`theme-day.wav` / `theme-night.wav`。
- **运行时目录按类型**：
  - `resources/models/`——烘焙 glb + 按 kind 分文件的索引 JSON（`building` / `field` / `nature` / `villager.json`，
    schema 见 ADR-002 / ADR-003；四份即 manifest，不汇总，加载/校验见 ADR-006）；
  - `resources/audio/`——WAV + loop/gain 元数据（P3.4 烘焙，P6 播放，计划 §7.3）；
  - `resources/l10n/`——文案，文件名 = BCP 47 locale（`en.yaml`、`zh-Hans.yaml`），
    key 用点分模块前缀（`build.lumber.name`，计划 §7.4）。
- **应用图标**：`assets/Icon.png`，1024² 方形；macOS 的 `.icns`、Web 的 `icon-192/512`
  由 `nsgo build` 从它生成，不手工维护派生件。
- **一源一产物**：同一源在 `resources/` 下只有一个路径；需要多份（多语言除外）说明它们同源，
  烘焙脚本负责展开。

## 许可清单（新增资产必须先登记）

| 资产 | 来源 | 许可 | 备注 |
| --- | --- | --- | --- |
| `assets/fonts/Baloo2.ttf` | Google Fonts（Baloo 2，Ek Type） | SIL OFL 1.1（TS 仓 `public/fonts/OFL.txt` 同源） | TS 侧原为 woff2；NSGo 只收 TTF/OTF，用 TTF 源 |
| `assets/Icon.png` | 自产（几何复刻 TS `public/favicon.svg`，Tent & Ember 品牌） | 项目自有，无第三方 | 1024²；由 `assets/Icon.svg` 烘焙 |
| `assets/favicon.svg` | TS `public/favicon.svg`（v0.4.8） | 项目自有，无第三方 | 32×32，16/32px 可辨帐篷与旗 |
| `assets/start-bg.webp` | TS `public/start-bg.webp`（v0.4.8 黄昏营地实景） | 项目自有，无第三方 | 2560×1440；拷贝到 `cmd/tiny-town/resources/start-bg.webp` |
| `assets/og-card.webp` | TS `public/og-card.webp`（v0.4.8 分享卡） | 项目自有，无第三方 | 1200×630；nsgo.yaml `web.image` |
| `testdata/golden/golden.json` | TS `scripts/collect.ts` 产出 | 项目自有 | 测试夹具，非运行时 |

规则：

1. 第三方资产必记 **来源 URL + 许可 + 是否改动**；OFL 字体的改名/再分发遵守 OFL 条款。
2. 构建产物里的 `THIRD_PARTY_NOTICES.txt` 是工具链自动生成的法律清单；本表是内容侧的
   对应物，**两边都要有记录**（计划 §P7 发布检查）。
3. TS 参考仓拷贝来的资产视为项目自有（同一项目），但要注出源路径，便于对账。

## 体积意识

- Web 预算：wasm gzip ≤ 12MiB（`benchmarks/web-budget.json`，CI `game size` 把关）；
  小程序实验端 2MB 硬上限（NSGo-调研报告）。
- `resources/` 进包体另计（P7.2 收口预算时纳入）；加大文件前来一句：**四端都扛得住吗？**
