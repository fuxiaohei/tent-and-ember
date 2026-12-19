# AGENTS

给在本仓库工作的编码 Agent / 协作者的约定。

## 事实来源

- 任务、人日、阶段与质量门：[tiny-town-迁移实施计划.md](../tiny-town-迁移实施计划.md)（唯一事实来源；完成项记入其「进展记录」）。
- 迁移依据与路线判断：[tiny-town-迁移NSGo-可行性评估.md](../tiny-town-迁移NSGo-可行性评估.md)。
- NSGo 能力与平台缺口：[NSGo-调研报告.md](../NSGo-调研报告.md)。
- TS 参考实现：[../tiny-town](../tiny-town)（**只读**，golden/截图/行为的对照基准）。这是 **`v0.4.16` 的冻结拷贝（rev `a6b4819`，提交信息「chore: 发布 v0.4.16」；tag `v0.4.16` 已推 origin）**（2026-12-18 阶段边界由 v0.4.8/rev `354c5b9` 升级；`tiny-town/` 工作树在 `dev` @ `a6b4819`，origin=本机开发仓、只读口径不变），与 live 仓脱钩、**不再追它的更新**；升级参考版本 = 重新拷贝 + 重生成语料/金样 + 重跑对拍，把读到的 rev 记进进展记录/提交信息。测试文件头注的 rev = 镜像该用例时读取的 TS rev（可能是迁移期旧 rev）；行为等价性以 `internal/sim/world` 对拍语料（`pinnedTSRev = 354c5b9`；语料仍生成自 v0.4.8 行为面，P9.6 重生成时升 `a6b4819`）为准。P7B.0 已重钉口径/save 合同/golden，P7B.1 已实现拓土/分块地图/矿点，P7B.2 已实现新材产业链/建筑升级/科技卡与商队扩展（core+world），P7B.3 已实现住址工具架与仓库送货小车，P7B.4 已实现路网/交通与经济规则换代（近道/石板路/载重/派工加权/维护年龄/节庆费率/净速率趋势），P7B.5 已实现下雪规则与 AGE III 经验/里程碑/建城收尾（含建城总结 UI），P7B.6 已实现渲染/模型资产/音频增量（121 GLB、雪盖/石路/矿点/显形/换图/定格白天、村民 clay 姿态与 240 金样、42 条音频），P7B.7 已实现 UI/HUD/交互面与三槽（四页建造菜单/科技 offers/地块新字段/人物工具加成/AGE III 资源栏/时间栏折叠与日夜天气开关/挂机恢复/三槽载入/新图标与 i18n），P7B.8 已完成 Tent & Ember 品牌适配（brand tokens/启动页 logo·文案·家具/黄昏背景/favicon·Icon/og-card/Web 元信息/文档名称清扫）；**P7B.9 已完成收口**：v0.4.8 语料 16 场景（14 既有 + `seed-999-age3-220d` AGE III 完整线 + `seed-42-snow-20d` 雪/趋势）按 `354c5b9` 重生成、两跑字节一致、`TestConformance` 全绿；对拍顺手修了 `great-camp` 营地族归类（`IsCampBuilding`）、鱼恢复年景倍率（鱼汛 1.5 / 鱼荒 0.7）与 `MilestoneProgress` JSON 键形；全仓 `go build/vet/test` 与 `GOWORK=off` 双模式回归、打包/截图收口见计划进展记录。

## 品牌与标识边界（v0.4.8 起；P9.0 标识随 v0.4.16 统一）

展示层名称是 **Tent & Ember（帐篷与篝火）**，宣传语「从一顶帐篷，到一座灯塔。」/ "From one tent to a lighthouse."；品牌色 token `--brand-*`（`internal/ui/tokens` 的 `Brand*`）只管启动页 / 品牌物料，页面底色 `#eaeaea` 与游戏内/地图渲染色（`models/kit/palette.ts`）口径不变。**标识（P9.0 D1=A，2026-12-18 用户拍板跟随上游）**：Id `dev.tent-and-ember.app`、存储键 `tent-and-ember/*`（lang/music/sfx/autosave）、存档目录 `os.UserConfigDir()/tent-and-ember/`、导出文件名 `tent-and-ember-<槽>-<图>.json`、GitHub 仓库 `fuxiaohei/tent-and-ember`——对齐上游 0.4.15 项目标识统一（`469c8d6`）；旧 `tiny-town/*` 键/目录不再兼容、**不做迁移**（游戏未发布）。Go 模块/包名 `tiny-town-go` 与日志前缀 `tiny-town/<模块>` 属内部标识，不改。

## 硬规则

1. **模拟层 1:1 移植**：`internal/sim` 与 TS 行为一致，不改规则、不改数值。golden 预期值不得单侧修改；要改必须 TS 侧同步并重新导出 `test/fixtures/golden.json`。
2. **渲染只读 `view()` 快照**：`internal/render`、`internal/ui` 不得绕过 `internal/game` 的快照接口直接改模拟状态。
3. **依赖不升级**：`go.mod` / `go.work` 的 nsgo 版本只在阶段边界动，规则见 README「依赖固定与升级」。
4. **不加玩法**：v1 只做 parity（计划 §0「明确不做」）。
5. 提交格式 `type: 描述`，**消息就一句话**（≤ 120 字左右；不写正文/列表/流水账，细节写进计划进展记录）。反例：把改动清单、背景、教训全塞进消息。正例：`feat: P4.5-2 村民刚性蒙皮动画与家边闲逛`。PR 附 golden / 截图结果。
6. **不主动 push**：本地 commit 即可；只有用户明确说了才执行 push。

## 构建与测试

```sh
go build ./... && go vet ./... && go test ./...
```

Go 1.27.4+。改动 `internal/sim` 后必须跑全量 golden 对拍（P2 起 `go test ./internal/sim/...`）。

**提交前测试只跑相关，不跑全包**（2026-12-10 定）：全仓 `go build ./... && go vet ./...` 过编译后，用 `go test -run` **只跑本次改动触及的用例**（改哪个模块跑哪个：villager → `TestVillager|TestWalker|TestCheer`，camera/selection → `TestCamera|TestFly`，建筑/树 → `TestTree|TestBuilding|TestRock`，天气 → `TestWeather|TestCloud`……）。**整包回归只在阶段出口/收口提交前跑**（`internal/render` 全量 ~110s、G2 场景 ~1min/张，日常拖不起）；G2 截图测试照旧 `TINY_TOWN_SHOTS=1` 门控后台跑。

**UI/行为测试走空桩、别拖整个 game 渲染**（2026-12-12 定）：UI 行为测试（HUD 文本/时序/弹窗流）给 `ui.Config.SceneFactory: game.NullSceneFactory`——不画一个三角形，`cmd/tiny-town` 整包秒级；**`nsgo test -target` 全程重**（真窗口 + advanceReal 真等待 + 真渲染），只在明确要截图时小步跑，**不作验收关卡**。视觉验收 = dev 实机用户目验（「自己改代码、用户自己测」）。目标是测到关键行为，不是把整个游戏画完。

## 日志、错误与调试（细则见 [docs/日志与错误规范.md](docs/日志与错误规范.md)）

1. 日志用标准库 `log`，前缀 `tiny-town/<模块>: `；只记低频事件，不记逐帧/逐格。
2. 装载器/校验器返回 `*loaderr.Error`（file:line:col: field: problem; fix），样板 `internal/assets/load.go`。
3. 调试开关 = `-tags release`（gamedebug 整包空操作）；日常调试 F3 开 overlay，业务代码不写 `if debug`。

## UI 经验（P0.5 spike 实证，见 docs/p0.5-UI-spike记录.md）

1. **文本框高度 ≥ 1.7× 字号；`LineHeightMultiple` 别给 1**：注册字体（Baloo 2）+ 系统 CJK fallback 混排的行高取大者；框矮了文本**整块不绘制**（不报错）。**补充（P5.2 实测）**：纯 CJK 文本挂拉丁主字体（FontFamily=Baloo 2）时，行高 1 的文本盒按主字体度量、CJK 回退字面（≈1.2–1.4×）顶出盒外**被削顶**（「一款温馨…」顶部缺笔画，不报错）——`tokens.TextStyle` 统一 **1.3**；浏览器 CSS `line-height:1` 不裁字面，别照抄。
2. **tooltip 开合用显式 `OnMouseEnter/OnMouseLeave` 驱动**（tiny-town 同款）；`base.Tooltip` 只管气泡呈现。
3. `core.Length`（结构体，`core.Pt()` 构造）与 `core.Points`（数值，`FontSize`）别混用。
4. `RegisterFont` 只收 TrueType/OpenType，不收 woff2。
5. **NSGo ≠ CSS，差异随手记账本**：布局/边框/文本/指针/滤镜语义与浏览器 CSS 不一致
   （FlexShrink 默认 0、空 View 吃 Gap、BorderColor:0 不是透明、文本不吃容器色…），
   **照抄 TS 样式前先查 [docs/nsgo-样式与CSS差异账本.md](docs/nsgo-样式与CSS差异账本.md)**；
   自己撞到新差异**当场记一条**（坑 → 修法 → 出处）——账本是后续阶段照抄 TS 的第一道防线。
6. **慢表（`HudData` 等快照）字段规约**（2026-12-13 实测：`Petition.Left` 倒计时每帧变
   → `DeepEqual` 每帧为假 → 整棵 HUD 重建，fps 108→29、整机 CPU 7%→126%）：
   - **禁止**放「每帧必变的派生量」——倒计时剩余秒、动画/生长进度插值、瞬时速度。
     要显示就放 `Volatiles` 取值口或独立信号，**或在源头量化到显示粒度**（例：请愿
     剩余时间只显示天 → 量化到天）。
   - **禁止**让字段成为 `NaN`：`DeepEqual` 对 `NaN != NaN`，一个 NaN 字段会让去抖**永久
     失效**（症状同"字段每帧变"，但更难查）。比率类计算先判分母。
   - 去抖比较**手写 `Equal`**（标量 `==`、切片 `slices.Equal`、映射 `maps.Equal`），
     不要用 `reflect.DeepEqual`：实测慢表 6.2µs/次、7 次分配；手写 20ns、零分配。
     sim 侧同一规矩（`PlantationFarm.Equal` 1.4µs → ~50ns，每帧每园都跑）。
