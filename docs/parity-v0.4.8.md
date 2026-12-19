# v0.4.8 Parity 清单（P8.1 复核 · P8.2 收口）

- 对照基准：TS 参考实现 [`../../tiny-town`](../../tiny-town) @ **v0.4.8（rev `354c5b9`）**（README / DEVELOP / `docs/release-0.4.8.md` / `docs/plan/0.4.0-overview.md`）。
- Go 基线：`nsgo` 分支 `e9cabf6`（P8.1 签字）+ P8.2 工作树。
- 复核方式：P8.1 功能逐项对照源码/测试/语料/截图；P8.2 按清单修缺口、补测试/截图/实测并复验。
- 优先级口径：
  - **P0**：阻塞 RC/发布（打包、核心行为、数据正确性）。
  - **P1**：影响体验/明确偏离 TS 或计划验收，8.2 应闭环或由负责人明确降级。
  - **P2**：轻微打磨、历史/文档清理、载体差异记录或补证据。
- 状态口径：✅ 一致（有代码+测试/语料/截图证据）；⚠️ 部分一致/待补证据；❌ 已知不通过；➖ 载体差异/明确不迁，记录接受。

## 处置摘要（P8.2 后）

- **全部 P0/P1/P2 已闭环或由负责人接受偏差**：原 P0×1、P1×4 已修复/接受；P2×4 已补证/清理/汇总。
- **#29** macOS `Info.plist`：加 `scripts/package-macos.mjs` 临时护栏（修补裸 `&` → `&amp;`、ad-hoc 重签、`plutil -lint`、重打 dmg），重打 arm64/x64 包并复验；NSGo v0.6.0 上游问题保留提醒，升级后脚本可退役。
- **#11** 音频：切季 2.5s 双线 crossfade（出 0.4s / 入 0.8s）、后台生命周期暂停/恢复、音效开关恢复环境音目标；新增 `internal/audio/mixer_test.go` 三个运行时测试。
- **#26** reveal：负责人确认接受「树/石矿/路按显形序弹出」为 P2 有意偏差（不补逐顶点 alpha；地面/湖/网格线已有逐顶点 smoothstep）。
- **#27** 新面板截图：补 8 张真窗口中文截图（HUD AGE III、800×720 窄窗、贸易坞卖/买、生产分页、地块卡新字段/升级、人物卡工具架、三槽载入），并修截图抓到的真 bug（科技卡/建造卡简介叠字、资源数值行高、窄窗 AGE III 右列压资源栏）。
- **#31** DebugBar：`gamedebug.Enabled()` 门控 + release 测试。
- **#32/#33/#34/#35**：载体差异清单成文；补 draw/800×720/Web 首屏实测证据；完成 i18n 与 TS 逐键 diff 并修 20 处文案；清理计划/注释/旧 45d 场景描述/trace 调试分支。
- 其余 26 项复核为 **✅ 一致**。

## A. v0.4.0 十二项（继承）

| # | 项目 | 优先级 | 状态 | Go 证据 / 落点 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | 目标条 / 镇志 / 25 里程碑 | P0 | ✅ | `internal/sim/milestones.go`；`ui/home/goalbar.go`/`chroniclepanel.go`；`TestV048GoalBarAge3Texts`、`TestV048ChroniclePanelAge3Column`、`TestV048Age3MilestonesWorld`、16 场景对拍 | 计划 7B.5 行写的「先 milestone/age 后 founded」与 TS/Go 实际 `camp → founded → milestone/age` 相反，属文档口径错，见 #35 |
| 2 | 村民名片（六特质·心情·工具架·愿望） | P0 | ✅ | `internal/game/selection.go`；`ui/home/tilecard.go`；`TestSelectedVillagerWishShape`、`TestMoodSettleStarveAndRecover`、`TestSelectionSupplyAgeGate`、`TestV048TileCardNewFields` | AGE III 工具架来源行已接 |
| 3 | 离乡与迁入（门外客人答复） | P0 | ✅ | `internal/sim/world/migration.go`；`TestDepart*`/`TestArrive*`/`TestSettleGuests*`；对拍语料覆盖 guests | 与 TS 同口径 |
| 4 | 节庆简盛办（盛办现价含金币） | P0 | ✅ | `sim/festival.go` + `world/festival.go`；`TestFestivalCostOf`、`TestFestivalConfirm`/`TestFestivalMissedAndHeld`；TownDock 节庆块 | 3 食 2 柴 + 人均 1~1.5 金币已入视图/确认 |
| 5 | 请愿 | P0 | ✅ | `world/petition.go`；`TestPetitionRaiseAndSettle`/`TestPetitionFestivalFall`；GoalBar/TileCard 愿望行 | — |
| 6 | 年景与过冬预估 | P0 | ✅ | `sim/omen.go`；`TestActiveOmenOf`、`TestFishRecoveryOmenRate`；TownDock 年景/冬耗；对拍 | 7B.9 补齐鱼汛/鱼荒恢复倍率 |
| 7 | 组合订单 + 金币买货 | P0 | ✅ | `sim/trade.go` + `world/trade.go`；`TestDeliverOrder`、`TestBuyResources`；TradeDock | 语料覆盖交割/买入拒绝与成功路径 |
| 8 | 三张科技卡（AGE II） | P0 | ✅ | `sim/balance.go` `TECH_SPECS`；`world/tech.go`；`TestV048TechOffers`；TradeDock offers | v0.4.8 扩为 12 张（#16） |
| 9 | 四种岛 | P1 | ✅ | `sim/terrain.go`；`TestTerrainKindsBuildable`/`Effect`；地图 golden；New Game 四选一 | 展示页 `/map.html` 不迁（见 #32） |
| 10 | 照片模式（取景/合成/保存） | P1 | ✅ | `ui/home/photobar.go`、root 拍照链路；`TestPhotoBarToggleAndPointer`；`PhotoFileName` 测试 | 桌面用 `cx.SaveFile` 存盘框替代浏览器 `a[download]`（见 #32）；照片快门真窗口冒烟 P4B 已过 |
| 11 | 环境音与节庆配乐 | P0 | ✅ | `internal/audio/{mixer,ambience}.go`：`musicCrossfadeSeconds=2.5`（旧轨 0.4s 出 / 新轨 0.8s 入）、`core.Env().Lifecycle()` 后台暂停与恢复、`SetSfxEnabled` 重开恢复环境音目标；`internal/audio/mixer_test.go`：`TestMixerBackgroundPausesAndResumes`/`TestMixerSeasonCrossfade`/`TestMixerSfxToggleRestoresAmbience`；音频 manifest 42 条 | P8.2 已修：切季 crossfade 2.5s + 页面隐藏/后台暂停 + 运行时单测。固定每季一循环、`ambienceListenTrim=0.84` 为已接受听感口径（#32） |
| 12 | 存档/读档（三槽、旧档兼容） | P0 | ✅ | `game/savestore.go`；`sim/save.go`；`TestSaveStoreRoundtrip`/`TestManualSlotFor`/`TestWriteManualSaveRoundtrip`；`TestFullSaveRoundtrip`/`TestOldDenseSaveCorpus`/`TestLoadOldSaveDefaults`；三槽 LoadModal/Start | localStorage 改文件存储（#32）；三槽 `manual/manual2/auto`、导出、载入本地 JSON 已接 |

## B. v0.4.8 增量

| # | 项目 | 优先级 | 状态 | Go 证据 / 落点 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 13 | AGE III 完整线：拓土（`land1` 第二块地）+ 2×2 分块/矿点 | P0 | ✅ | `sim/parcels.go`/`deposits.go`；`world/expansion.go`；`TestExpansion*`、seed 3/cw 金样；对拍 `seed-999-age3-220d` 达成 `land1`→新地建城 | 主岛/旧档不变；`?seed=`/`?load=` 直达不迁（#32） |
| 14 | 新材产业链：黏土/砖/金属/工具 + 采土场/采矿场/砖窑/工坊/石料场/石院居所/迁移者营地 | P0 | ✅ | `sim/brickKiln.go`/`workshop.go`/`harvest.go`；`world` 生产/仓储/加工；`TestBrickKiln*`/`TestWorkshop*`/`TestV048BrickKiln*`/`TestV048NewLandKilnAndWorkshop`/`TestV048MigrantCampStoreNode` | 语料 8 项新建筑/升级全部出现 |
| 15 | 建筑升级（采石场→石料场、住宅→石院居所、伐木场→timber camp） | P0 | ✅ | `sim/construction.go`；`world/upgrade.go`；`TestV048StoneYard`/`TestV048StoneResidence`/`TestTimberUpgrade*`；语料 `upgradeQuarry`/`upgradeResidence`/`upgradeLumberCamp` | 等级/价格/保留编号/暂停重走与 TS 对拍 |
| 16 | AGE III 科技（8 常规 + `land1`）、科技卡 offers、AGE III 卖池/新材订单 | P0 | ✅ | `world/tech.go`；`TestV048TechOffers`、`TestV048TradeDockOffers`、`TestV048StoneRoadsPurchaseAndView`；16 场景对拍 9 张卡全买下 | 买走不补、换期重抽、`land1` 必占一栏；`tradePoolOf(age)` 十选六 |
| 17 | 住址工具架与仓库补货车（5/10/15%、每日损耗、9–18 点、48 格、小车） | P0 | ✅ | `sim/supplies.go`；`world/supplies.go`；`TestV048SuppliesHourlyDispatchAndIncidents`/`TestV048SuppliesMultiWarehouseAndDecay`/`TestV048SuppliesLegacyAndSelectionViews`；语料工具架填货/补货车可见 | 小车按时刻表动画（TS 同为占位演示） |
| 18 | 路网/交通换代：近道、石板路 1.2×、48 格、种植园载重 20、派工 60/40 | P0 | ✅ | `sim/roads.go`/`delivery.go`/`population.go`；`TestV048StoneRoads*`/`TestV048LogisticsShortcutOnDelivery`/`TestV048MigrationStoneRoad`；`render/edgeSecondsOf` | 语料 `stone-roads` 覆盖 |
| 19 | 经济规则：维护分年龄、默认木 65/食 120、仓容 1200、节庆费用 | P0 | ✅ | `sim/consumption.go`/`festival.go`/`balance.go`；`TestConsumptionUpkeepCost`/`TestFestivalCostOf`；16 场景对拍 | — |
| 20 | 趋势净速率（整半点、死区 0.3/0.01、旧档平起步） | P0 | ✅ | `sim/trend.go`；`world/consumption.go`；`TestV048TrendNetRateWorld`/`TestV048StorageTrendsContract`/`TestV048ResourceBarAge3AndWeatherPaused` | — |
| 21 | AGE III 经验上限、25 里程碑、建城收尾条件/总结照片弹框 | P0 | ✅ | `sim/experience.go`/`milestones.go`/`citygoals.go`；`TestV048Age3ExperienceCapWorld`/`TestV048CityGoalWorld`；`TestV048CityReportPanelRenders`、`TestDriverCityCompletedEvent`；语料 `cityCompletedAt` 达成 | 只记一次/读档不补弹 |
| 22 | 下雪盖雪（整点 ±1%/3%、封顶 20%、逐件哈希、幼林/黏土豁免） | P0 | ✅ | `sim/snowcover.go`；`world/snow.go`；`TestV048SnowCoverWorld`；`render` 雪树/石/矿金样；语料雪 0.2 与融雪 | — |
| 23 | 新界面/HUD：四页建造、科技 offers、地块/人物新字段、时间栏折叠、日夜/天气/钉住、三槽、图标/i18n | P1 | ✅ | `ui/home`/`ui/start`/`ui/i18n`/`ui/icons`；`home/v048*_test`、`start/v048_load_test`、`cmd/v048_ui_test`、`cmd/v048_shots_test` | 逻辑测试与样式钉值全绿；新面板真窗口截图见 #27 |
| 24 | 模型/音频增量：121 GLB、23 建筑三态、4 作物、240 姿势、42 音频 | P0 | ✅ | `internal/assets`（137 记录/42 音）、`render` 金样/`TestBuildingsRenderSmoke`/`villager_pose_test` 240 case、`bake-audio` manifest sha | 静态资产与金样一致；音频播放差异见 #11 |
| 25 | Tent & Ember 品牌适配（brand tokens、启动页、logo/favicon/Icon/og-card、展示名、Web 元信息） | P1 | ✅ | `ui/tokens`、`ui/start`、`ui/i18n`；`TestV048BrandStrings`/`TestV048StartBrandPage`/`TestV048FaviconAndBrandAssets`；1440/800 启动页截图；Web title/og/theme-color | Id/存储键/路径/包名/GitHub 地址保持 tiny-town；macOS plist 问题见 #29 |
| 26 | 2×2 地图逐格 reveal（地面/湖/网格 alpha；树石矿/路按序） | P2（原 P1） | ➖ 已接受偏差 | `render/scene.go`/`ground.go`/`shaders.go`；`TestRevealOrderHelpers`/`TestSetMapAndRevealAndDayNight`；`v048_shots_test` 2×2 雪景冒烟 | 负责人 2026-12-16 确认接受：树、石矿、路按 reveal 序过滤弹出，不补逐顶点 alpha（地面/湖/网格线已有逐顶点 smoothstep alpha） |
| 27 | 新面板真窗口视觉验收（CJK 削顶、窄窗限高、中文内距、GoalBar pill） | P1 | ✅ | `cmd/v048_shots_test.go`：`TestV048MissingPanelShots` 补 `v048-hud-age3-zh.png`/`v048-hud-narrow-800x720-zh.png`/`v048-trade-dock-offers-zh.png`/`v048-trade-dock-buy-zh.png`/`v048-build-dock-production-zh.png`/`v048-tilecard-new-fields-zh.png`/`v048-villagercard-supply-zh.png`/`v048-load-modal-zh.png`（连同既有 7 张）；`TestV048HudNarrowAge3NoOverlap`；样式钉值 `v048_style_test` | 逐张中文目检无削顶；截图抓到并修：①科技卡/建造卡简介横向叠字（`buildBlurbText` 的 `mutedIconText` NoWrap 继承 + flex 列居中按 max-content 量宽 → `WhiteSpaceNormal`+`Width:100%`，卡补 `FlexShrink:1`，账本 #28）②资源数值行高改 TS `line-height:1` ③≤900 且 AGE III 三行资源栏时右列顶 164→190（TS 固定 164 会叠 14pt）。`TestV048CardFlexShrink`/`TestV048HudNarrowAge3NoOverlap` 护栏 |
| 28 | Web 打包体积/显示名/图标/OG 复核 | P0 | ✅ | `Tent & Ember-0.1.0-web` 137.7MB；`game size` PASS raw 31.15/40MiB、gzip 9.98/12MiB；index title/og/theme-color #eaeaea、manifest、favicon/Asset 图标 | 首屏实测见 #33（本机 headless Chrome ready 0.59–0.65s） |

## C. 平台/工程/文档补充核对（README / DEVELOP）

| # | 项目 | 优先级 | 状态 | Go 证据 / 落点 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 29 | macOS 打包显示名/图标与 `Info.plist` 合法性 | P0 | ✅（临时护栏） | `scripts/package-macos.mjs`：`nsgo build -target macos -release -installers=false` → 修补裸 `&` 为 `&amp;` → `codesign --force --deep --sign -` + `codesign --verify` + `plutil -lint` → `hdiutil` 重打 dmg（含 `.sha256`）；重打 `Tent & Ember-0.1.0-macos_arm64/x64`，dmg 挂载内 plist `plutil -lint` OK；arm64 `--seed 42` 5s 冒烟无 panic/error | 上游 NSGo v0.6.0 `plistHead` 未 XML 转义仍存在（已记 scratchpad）；升级 NSGo 后可退役脚本；发布前重建四端包归 P8.3 RC |
| 30 | 基础交互/镜头/地形/落位提示/Esc/空格闸（README/DEVELOP 基线） | P1 | ✅ | `render/camera_test`（camera-anchors）、`input_test`、`placing_dock_probe_test`、`construction_test`、`hud_test`；`TestBuildHintTextBoxFits` | 拖拽 pointer capture 与触控板细节属 NSGo 载体差异（#32） |
| 31 | DebugBar 仅 DEV 展示（DEVELOP 约定） | P1 | ✅ | `internal/ui/home/hud.go`：`debugBar` 仅 `gamedebug.Enabled()` 时进右列（`rightBars`）；`hud_debug_test.go` `TestHudDebugBarOnlyInDev`（断言 `app.Exists("id:hud-debug") == gamedebug.Enabled()`；默认与 `-tags release` 均过） | release 构建不再渲染 FPS/三角形/draw 与季节/天气下拉 |
| 32 | 平台/载体差异与明确不迁项 | P2 | ➖ 已接受（已汇总） | 见本文件「已接受的载体/平台差异（#32）」一节 | 均为已接受载体差异；最终发布说明引用该节 |
| 33 | 完整 AGE III 2×2 性能/800×720/Web 首屏复测 | P2 | ✅ | ①draw：`TestBuildingsRenderSmoke`（全部 23 建筑×三态 69 工地）`draw=19 / tris=239141`；`TestV048ExpandedMapNewBuildingsSmoke`（2×2 新八座+雪/石路）`draw=20 / tris=282549`，均远≤150。②800×720：`TestV048HudNarrowAge3NoOverlap` 资源栏 `x=16,y=72,w=460,h=106`（底 178）vs 右列 top 190 无重叠（窄窗截图目检）；后补修正见 #27。③Web 首屏：本机 headless Chrome/Playwright 1280×800 三次，load 事件 17–27ms、应用 ready（launch 移除/canvas 挂载）590–645ms、wasm.gzip 10.47MB（`game size` 10,465,791 B）、无 pageerror；Web size PASS raw 31.15/40MiB、gzip 9.98/12MiB | 首屏为本机 localhost 暖缓存实测，非公网冷启动；RC 实机 arm64 `--seed 42` 5s 日志 `fps=121.7 cpu=33% draw=21 tris=176112`（开局场景），满城长时间采样仍未做，沿用 P4.9/升级 A/B ~115–120fps 与当前 draw 19/20 余量；首屏/打包最终数据以 `RELEASE.md` 为准 |
| 34 | 中英文文案与 TS 逐条一致性 | P2 | ✅ | 与 TS `src/strings/{zh-CN,en}.ts` 逐键/逐函数模板 diff（各 639 叶；Go 内部双表齐整）；修 20 处用户可见差异：zh `festival.market`「赶集 ×1.5」、tips[13]、科技名 4 项（砖头/开拓土地/石院居所/工具厂）、科技说明 5 项（包菜/小麦/第二片地图/机械/石板路）；en `festival.market`、tips[13]、buyAria、weather.countdown、experience.hint/aria、population.jobsAria、goals.aria 前缀/经验后缀、petition.left 单数；`v048_ts_parity_test.go`/`v048_i18n_aria_test.go` 回归 | 剩余差异为未迁 `pages/assets` 的素材页文案、调试/遗留占位键（`business`/`menuDev`/`techDev`/`age3Tasks`）、以及 Go 用 `*Fmt` 字段实现 TS 函数模板（输出已逐项比对）；无用户可见文案差异 |
| 35 | 文档/旧语料定位/遗留注释清理 | P2 | ✅ | 计划 P7B.5 goal 顺序改「camp→founded（建城完成）→milestone→age」；`world/{trade,petition,upgrade,festival}.go` 及 4 个测试头注的「暂不进 index.go」清理为已进 `GameSchedule`；`scripts/trace.mjs` 删 `TRACE_PLAN_ONLY`/`TRACE_PROGRESS`/`TRACE_DEBUG` 分支（保留 `TRACE_ONLY`/`TRACE_STEPS` 过滤），45d 场景 note 改为 AGE I/II 长局并指向 `seed-999-age3-220d`；`testdata/golden/traces/README.md` 同步 45d 定位与 AGE III checkpoint 每 300 步 | 计划/README/AGENTS 已同步 P8.1/P8.2 状态 |

## P8.2 执行结果（已完成）

1. **P0 #29**：`scripts/package-macos.mjs` 临时护栏；重打 macOS arm64/x64 app+dmg，`plutil -lint`/dmg 内 plist 校验/`codesign --verify` 全过；arm64 `--seed 42` 冒烟通过。
2. **P1 #31/#11/#27**：DebugBar 按 `gamedebug.Enabled()` 门控并加默认/`-tags release` 测试；音频 2.5s 切季 crossfade + 后台暂停/恢复 + 3 个运行时测试；补齐 8 张新面板中文真窗口截图并修截图暴露的 3 个样式 bug（卡片简介叠字/资源数值行高/窄窗 AGE III 右列压栏），补几何/卡片护栏测试。
3. **P1 #26**：负责人确认接受按序弹出，降为 P2 有意偏差；不补逐顶点 alpha。
4. **P2 #32/#33/#34/#35**：载体差异清单成文；draw/窄窗/Web 首屏实测并入清单；与 TS i18n 逐键 diff 并修 20 处文案 + 回归测试；计划/注释/45d 场景描述/trace 调试分支清理完成。
5. **回归**：见进展记录（全仓双模式测试、`TestConformance` 16/16、目标截图、打包/体积门）。

## 已接受的载体/平台差异（#32）

- **存储**：浏览器 `localStorage` → 应用配置目录文件；存档导入导出走系统/浏览器文件。（键名复核时为 `tiny-town/*`；**P9.0 D1=A（2026-12-18）起随上游 0.4.15 统一为 `tent-and-ember/*`**，旧键不迁移——本行随 v0.4.16 追平更新口径。）
- **照片导出**：浏览器 `a[download]` → 桌面 `cx.SaveFile` 存盘框；照片仍不写存档。
- **输入**：无 DOM pointer capture / 浏览器手势细节；鼠标拖拽、滚轮缩放、触控捏合在 NSGo 内按平台事件实现。
- **直达参数**：`?seed=` / `?load=` 启动直达不迁（New Game 配置与三槽照常）。
- **页面/工具**：`pages/assets`、`pages/map`、`bench`、`tech-preview` 与 TS 截图脚本不迁（素材/地图展示不是游戏交付面）。
- **音频听感**：固定每季一循环；`ambienceListenTrim=0.84` / `windListenTrim=0.45` 为试听调音口径（切季淡入淡出已对齐 TS 2.5s）。
- **平台/上游**：NSGo v0.6.0 macOS `Info.plist` 转义 bug 由 `scripts/package-macos.mjs` 临时护栏绕过（升级后移除）；macOS 发布包由本脚本重签/重打 dmg，Linux/Windows 四端包在 P8.3 RC 统一重建。
- **开发档差异**：DebugBar 仅 `gamedebug.Enabled()`（debug 构建）显示，release 与 TS `import.meta.env.DEV` 对齐；开发档目标条弹层流内挂法（账本 #26）仅在 DEV 可见。

## 签字记录

- 复核：Pi coding agent，2026-12-16（基于 `c1752ac`）。
- 负责人确认：**已签字 · 2026-12-16 · 批准清单并确认 #26 接受按序弹出、#29 用临时打包护栏后进入 P8.2；P8.2 收口完成**。
