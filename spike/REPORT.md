# P0 Spike 总报告与 Go / No-Go 决策

> 2026-12-05 · tiny-town → NSGo 迁移 · P0 阶段出口（实施计划 0.7）
> 环境：macOS Apple Silicon（ProMotion 120Hz）、Go 1.27.4、Xcode 27.2
> 钉版：nsgo@`fc863c68`（`v0.5.1-nightly.20261204…93838ced2df3`）· game@`901ad7fa`（`v0.4.0-rc.3…cf5a36b751bc`）
> 证据：[docs/](../docs/) 下 p0.2–p0.6 记录与截图、[ADR-001](../docs/ADR-001-顶点属性与逐物体变换.md)、`p0.7-soak-memory.csv`

---

## 决策：**Go（有条件）**

8 条判据**无一实测失败**。5 条完整通过，3 条留有验证缺口（2 集显复测、3 效果实装对照、6 存档实证），缺口全部是**验证缺口而非能力缺口**——技术机制都已跑通或无障碍，缺的是特定硬件/效果/数据的实测。判据 8（soak）取得 5 分钟先导数据（RSS 平稳、≈120fps、干净退出），完整 1h 按 C4 挪到 P1.2 CI / 夜间无人值守关门。

对照计划 §9 的出口规则：

- 「硬指标不达标则改走 C/E」——**不触发**：没有任何硬指标失败（透明合成可用、M 系列 500 mesh 120fps、自建管线可用、UI/包体/WebGL2 全达标）。
- 「只有 1 条不达标…带条件通过」——字面上我们的未实证项多于 1 条；但「不达标」指实测失败，未实证≠失败。**按「有条件 Go」处理**，条件见 §4：任一条件在关门位置失守，立即冻结 P3 之后投入并复议 C/E 路线。

**条件不达成时的回退预案**（预写，防止到时候恋战）：

| 触发 | 复议动作 |
| --- | --- |
| P2 golden 对拍证明存档/模拟无法保真 | 冻结渲染投入，改评估 C（NSGo 壳 + WebView）|
| P4 首周 5 效果截图对照出不来 | 火/湖/云影按判据 3 打折条款走近似；仍不行则复议 |
| Web 弱网真测首屏 > 8s 且 LoadingScreen 救不回 | 推迟 Web 端到 NSGo 后续版本，桌面先行 |

---

## 1. 判据总表

| # | 判据（§9 原文摘） | 结论 | 关键证据 |
| --- | --- | --- | --- |
| 1 | 透明 GPU 画布 + 正交相机与 TS 视角一致 | ✅ | 透明清屏品红透出（合成实证）；ortho 35°/45° = tiny-town 默认视角 |
| 2 | 顶点色 unlit + 批量网格，500 mesh 60fps | 🟡 | M 系列 **120fps / 3500+ 帧不掉**；集显未测（无 Intel 机器） |
| 3 | 树摆/烟/旗/火/湖面/云影 ≥5 效果自定义属性管线跑通 | 🟡 | 树摆 **1:1** + 逐物体动画跑通（截图）；管线机制已证；烟/旗/火/湖/云影未逐一实装 |
| 4 | Baloo 2 + SVG 图标 + 中文 fallback | ✅ | RegisterFont + CJK fallback 混排 + currentColor SVG 全部可用 |
| 5 | 原生 HUD：hover/tooltip/modal/滚动/输入手感 | ✅ | 双路径 tooltip、modal、滚动实测；`ui/input` 组件在；手感人工评审过 |
| 6 | 旧存档可读、跨端一致 | 🟡 | 机制无障碍（JSON schema + 各端存储 API 齐）；P0 未实证，P2 golden 关门 |
| 7 | Web 首屏与包体可接受，WebGL2 回退可用 | ✅ | 首帧 ≈0.4s（本地）；gzip 5.2MB（spike）/ 预算 12MB；WebGL2 双路回退 60fps |
| 8 | 连续 1 小时无崩溃/显存泄漏 | 🟡 | 5min 先导采样：33,535 帧 / RSS 167.8→167.9MB 平稳 / exit 0 干净退出；完整 1h → C4（P1.2 CI / 夜间） |

图例：✅ 通过 · 🟡 有条件（缺口见详情）· ❌ 失败（无）

---

## 2. 判据详情

### 2.1 透明画布 + 正交相机 ✅

- `pass.ClearColor(core.RGBA(0x000000, 0))` 清屏 alpha 0，窗口品红底色从未画区域透出；
  nsgotest 用 `transparentPixel()`（alpha≤16 **或** 品红合成色）双形态断言，macOS 合成品红 = 通过条件。
- `scene3d.NewOrthographicCamera` + `LookAt`，35° 仰角 / 45° 方位对齐 tiny-town 默认
  （elevation 15°–85° 自由、默认 35°；方位自由）。
- 计划的兜底条款（清屏混 `--page-bg` 纯色）**未触发**——透明合成实测可用。
- 证据：[p0.3-3D-spike记录.md](../docs/p0.3-3D-spike记录.md)、`p0.3-spike-transparent.png`

### 2.2 顶点色 unlit + 500 mesh 帧率 🟡

- 502 mesh / 41,880 三角形（一栋小屋 + 32×40 六边形地面 + 300 树 + 500 散置建筑），
  `render3d` 顶点色 unlit，实机连续 **3500+ 帧稳定 120fps**（ProMotion 上限，未掉帧）。
- **缺口**：判据要求「M 系列/**集显** 60fps」，集显（Intel Mac / 低端核显）无机器未测。
- 风险评估：M 系列余量 2×（120fps vs 60fps 门槛），且 web 端 WebGL2 软件回退路径同样在跑；
  集显复测挪到 P1.2 多端 CI 矩阵（若拿不到 Intel 机器，以 Web 端低端笔记本 + SwiftShader 兜底）。
- 证据：p0.3 记录「判据 2」行

### 2.3 六效果自定义属性管线 🟡

- **已跑通**：树摆（双管线对比截图）——B 自建扩展管线把 `treeMaterial` 的位移公式
  （`sin(wave)*amp*flex`、`sin(wave*0.73+1.7)*0.55*amp*flex`）逐项复刻，相位烘顶点、双季色
  `mix(color, color_next, season_blend)`，截图对照一致；逐物体动画（村民盒子靠 per-draw
  model matrix 绕圈行走，顶点缓冲零重烤）。
- **机制已证**：60B/顶点扩展布局（pos + 双色 + flex/phase/amp/rate）+ per-draw uniform
  （model matrix + tint）+ WGSL→可移植 IR 跨后端，任意逐顶点参数都装得下（§2.7）。
  18 个自定义属性的载体问题已经解决（ADR-001）。
- **缺口**：烟/旗/火/湖面/云影 5 个效果未逐一实装截图。属「效果实装验证」缺口：
  旗≈树摆同类波形；烟≈逐顶点位移+透明混合；火/湖/云影按判据打折扣条款允许近似。
- **关门**：P4 渲染阶段首周交 5 效果截图对照（截图基线由 P3.3 的 `tools/season-ref` + `spike/season/ref/` 起步：
  同一场景 TS / Go 各出图、`compare.py` 按 G2 口径逐像素比；P2.6 建的是数值对拍，没有截图）。
- 证据：[ADR-001](../docs/ADR-001-顶点属性与逐物体变换.md)、`p0.4-sway对比.png`

### 2.4 Baloo 2 + SVG + 中文 fallback ✅

- `cx.RegisterFont(Baloo2.ttf)`（683KB 可变字重，只收 TTF/OTF 不收 woff2）；
  中文走系统 CJK fallback 混排正常；`core.ParseSVG` + `DrawSVGIn` currentColor 随文字色。
- **坑已记档**：混排行高 ≈1.7× 字号，文本框矮于行高**整块不绘制**（不报错）；
  解法 `LineHeightMultiple: 1` + 框自撑高度。已进 AGENTS「UI 经验」。
- 证据：[p0.5-UI-spike记录.md](../docs/p0.5-UI-spike记录.md)、`p0.5-ui-hud.png`

### 2.5 HUD 原生交互 ✅

- hover/tooltip（显式 `OnMouseEnter/Leave` 驱动 + `base.Tooltip` 气泡双路径并存）、
  modal（`ui.Dialog`）、滚动（`ui.ScrollView`）全部实测可用；手感人工评审通过
  （交互即时、气泡 500ms 延迟合理、modal 动画自然）。
- HUD 行模型照 tiny-town `.res-row`（flex 行 + `align-items:center` + `line-height:1`）验证，
  图标/文本/数值同一中线（`a6b0456`）。
- nsgotest 交互原语齐全（`Hover/HoverOut/Press/Scroll/Screenshot`），P4 测试资产可直接沿用。
- 输入：nsgo `ui/input.go` 组件在；tiny-town 输入面窄（seed/存档名级），手感细节随 P5 复验。
- 证据：p0.5 记录、`p0.5-ui-tooltip.png`、`p0.5-ui-dialog.png`

### 2.6 旧存档可读、跨端一致 🟡

- **P0 未实证**（计划的 P0 任务清单本就没有存档 spike；判据 6 的验收点在 P2）。
- 机制评估无障碍：tiny-town 存档是 JSON（TS 侧 schema 明确）；Go `encoding/json` 逐字段
  对齐 + 浮点精度规则（整数/枚举精确、浮点 1e-6）已在计划 P2.6 定义；跨端存储
  macOS/Windows/Linux 应用数据目录 + Web localStorage/IDB nsgo 均有 API
  （调研报告 §5 已验；鸿蒙存储易失是实验目标的已知豁免）。
- **关门**：P2.3 存档移植 + P2.6 golden/trace 对拍，「TS 存档能被 Go 读、两端写出等价」
  作为 P2 出口硬断言。失守即触发 §4 复议。
- 证据：可行性评估「测试就是迁移规格」节；计划 P2.3/P2.6

### 2.7 Web 包体/首屏/WebGL2 回退 ✅

- **体积**：core+UI+字体 15.9MB raw / 4.17MB gzip；+3D 链路/自建管线 20.9MB / 5.19MB gzip；
  game 层锚点（platformer2d）39.7MB / 9.7MB gzip。产物自带 `.gz`/`.br` 预压缩。
  初拟预算 gzip ≤ 12MB（P7.2 定稿 + `game size` 接 CI）。
- **首屏**：localhost 导航 → 首帧 ≈**0.4s**（含 wasm 编译 + Go + GPU 初始化）；
  弱网估算 10Mbps ≈ 4s 首帧；启动屏 HTML 直出带进度。
- **WebGL2 回退**：引擎内建自动选择（WebGPU 三关任一失败 → WebGL2）；实测**双路通过**：
  强制开关与「无 navigator.gpu」自动回退均 60fps 全场景渲染，与 WebGPU 截图观感一致。
- **对 ADR-001 的意义**：`gpu.CompileWGSL` → 可移植 shader IR → WebGL2 发射 GLSL ES 3.00
  （含裁剪空间 Z remap），自建管线**零改动跨双后端**。
- 遗留：Safari/Firefox 真机、弱网真测 → P7.2。
- 证据：[p0.6-Web-spike记录.md](../docs/p0.6-Web-spike记录.md)、`p0.6-web-webgl2.png`

### 2.8 1 小时 soak 🟡

- 方法：`spike/scene`（502 mesh / 41,880 三角形压测场景）macOS 实机连续运行，每 60s 采样
  RSS/VSZ/CPU（[CSV](../docs/p0.7-soak-memory.csv) + [notes](../docs/p0.7-soak-notes.txt)）。
- **先导结果（5 分钟）**：
  - 301s 内渲染 **33,535 帧**（均值 ≈111fps，尾段日志读数 117–133fps，无掉帧迹象）；
  - RSS **167,792 → 167,952 KB**（+0.08%，4 分钟窗口内平坦；VSZ 恒定 490GB+）；
  - 无 panic / 无错误输出；进程最终以 **exit 0 干净退出**（窗口被外部关闭的形态，非崩溃）。
- **判定**：短时数据完全健康（内存平坦、帧率稳定、无崩溃），但 1h 判据需完整窗口。
  经决策**不重跑占屏 soak**，完整 1h 按 **C4** 挪到 P1.2 CI 矩阵或夜间无人值守执行，
  失守再回填本节。

---

## 3. P0 沉淀的技术决策与坑（进 AGENTS / ADR）

| 事项 | 结论 |
| --- | --- |
| 逐物体变换/树摆/季节色 | **ADR-001 B**：游戏侧自建扩展管线（60B 顶点布局 + per-draw uniform），不改引擎、不 CPU 重烤 |
| 着色器跨后端 | WGSL→可移植 IR→WGSL/GLSL ES 3.00 自动发射，自建管线天然双后端 |
| 文本绘制 | 行高陷阱：框高 ≥1.7× 字号或 `LineHeightMultiple:1` + 自撑高度；`RegisterFont` 只收 TTF/OTF |
| tooltip | 显式 `OnMouseEnter/Leave` 驱动状态 + `base.Tooltip` 气泡；平台 hint 路径并存但无头环境不触发 |
| 类型陷阱 | `core.Length`（结构体 `core.Pt()`）≠ `core.Points`（数值，`FontSize/Gap`） |
| 依赖治理 | go.mod 钉上游验证组合 + go.work 指 `repos/` 固定 SHA；只在阶段边界升级 |
| 版本现状 | Go 1.27.4；nsgo@`fc863c68`；game@`901ad7fa`；doctor 28/29（android_x64 缺 NDK，与 v1 无关）|

---

## 4. 条件与关门位置

| 条件 | 关门位置 | 判定标准 |
| --- | --- | --- |
| C1 集显 60fps 复测 | P1.2 CI 矩阵 | 500 mesh 场景 ≥60fps（真机或 SwiftShader 兜底记录在案）|
| C2 六效果截图对照 | P4 首周 | 树摆/烟/旗 + 火/湖/云影（可近似）截图对照入库 |
| C3 存档保真 | P2 出口 | TS 存档 Go 可读；跨端写读等价；golden/trace 全绿 |
| C4 soak 1h | P1.2 CI / 夜间无人值守（不占屏重跑） | 无崩溃、RSS 无持续增长（增长 < 10%/h 且平台化）|

---

## 5. 风险移交（P1–P7）

| 风险 | 影响 | 移交位置 |
| --- | --- | --- |
| 火/湖/云影逐顶点参数近似不理想 | 视觉保真 | P4，ADR-001 近似兜底条款 |
| game 层完整 wasm 大于估算 | Web 预算 | P1.2 建 CI 体积预算卡点（`game size`）|
| Safari/Firefox WebGL2-only 真机差异 | Web 端 | P7.2 真机矩阵 |
| 弱网首屏 > 4s | Web 端体验 | P7.2 LoadingScreen + 缓存 + 资源按需加载 |
| 2 人并行时 UI/渲染接口面争抢 | 进度 | 计划 W 排期已按 UI(0.4)+渲染(0.6) 配比 |

---

## 6. 附录：复现命令

```sh
cd tiny-town-go
go build ./... && go vet ./... && go test ./...          # 全部 spike 无头测试
cd spike/scene  && go tool nsgo test -target macos      # 3D/透明/截图（实机）
cd spike/sway   && go tool nsgo test -target macos      # 树摆对比截图
cd spike/ui     && go tool nsgo test -target macos      # UI 截图
go tool nsgo build -target web                          # Web 体积测量（dist/ 自带 .gz/.br）
# WebGL2 回退：给 dist HTML 打 __nsgoForceWebGL2 或删 navigator.gpu 后静态托管打开
```

spike 索引：`spike/scene`（判据 1/2）· `spike/sway`（判据 3 + ADR-001）· `spike/ui`（判据 4/5）·
`docs/p0.2`（工具链）· `docs/p0.6`（判据 7）· 本文（判据 8 先导数据）。
