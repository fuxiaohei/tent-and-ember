# v0.4.8 Parity 清单（P8.1 复核）

- 对照基准：TS 参考实现 [`../../tiny-town`](../../tiny-town) @ **v0.4.8（rev `354c5b9`）**（README / DEVELOP / `docs/release-0.4.8.md` / `docs/plan/0.4.0-overview.md`）。
- Go 基线：`nsgo` 分支 `c1752ac`（7B.9 收口后）。
- 复核方式：功能逐项对照源码/测试/语料 + 已有真窗口截图/打包结果；本次为清单复核，未改功能代码（功能缺口进入 8.2）。
- 优先级口径：
  - **P0**：阻塞 RC/发布（打包、核心行为、数据正确性）。
  - **P1**：影响体验/明确偏离 TS 或计划验收，8.2 应闭环或由负责人明确降级。
  - **P2**：轻微打磨、历史/文档清理、载体差异记录或补证据。
- 状态口径：✅ 一致（有代码+测试/语料/截图证据）；⚠️ 部分一致/待补证据；❌ 已知不通过；➖ 载体差异/明确不迁，记录接受。

## 待处置摘要

- **P0 × 1**：#29 macOS 打包 `Info.plist` 未转义 `&`（NSGo v0.6.0 上游，macOS 包当前 `plutil -lint` 失败；Web/二进制运行正常）。
- **P1 × 4**：#11 音频切季 crossfade 2.5s 与页面隐藏暂停未接；#26 树/石矿/路显形是按序弹出非逐顶点 alpha；#27 新面板真窗口视觉验收覆盖不全；#31 DebugBar 在 Go HUD 恒显示（TS 仅 DEV）。
- **P2 × 4**：#32 载体/平台差异汇总；#33 性能与首屏证据补测；#34 i18n 与 TS 文案逐条 diff；#35 文档/旧语料定位/清理。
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
| 11 | 环境音与节庆配乐 | P0 | ⚠️ | `internal/audio/{mixer,ambience}.go`；音频 manifest 42 条；`TestAudioManifest`；Playwright/SFX 烘焙记录 | **P1**：切季仍 0.4s 出/0.8s 入硬切而非 TS `SEASON_CROSSFADE=2.5s`；缺 `visibilitychange` 页面隐藏暂停；Go 音频运行时无自动化单测。固定每季一循环、`ambienceListenTrim` 为已接受听感口径（#32） |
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
| 23 | 新界面/HUD：四页建造、科技 offers、地块/人物新字段、时间栏折叠、日夜/天气/钉住、三槽、图标/i18n | P1 | ✅ | `ui/home`/`ui/start`/`ui/i18n`/`ui/icons`；`home/v048*_test`、`start/v048_load_test`、`cmd/v048_ui_test`、`cmd/v048_shots_test` | 逻辑测试与样式钉值全绿；视觉覆盖缺口记 #27 |
| 24 | 模型/音频增量：121 GLB、23 建筑三态、4 作物、240 姿势、42 音频 | P0 | ✅ | `internal/assets`（137 记录/42 音）、`render` 金样/`TestBuildingsRenderSmoke`/`villager_pose_test` 240 case、`bake-audio` manifest sha | 静态资产与金样一致；音频播放差异见 #11 |
| 25 | Tent & Ember 品牌适配（brand tokens、启动页、logo/favicon/Icon/og-card、展示名、Web 元信息） | P1 | ✅ | `ui/tokens`、`ui/start`、`ui/i18n`；`TestV048BrandStrings`/`TestV048StartBrandPage`/`TestV048FaviconAndBrandAssets`；1440/800 启动页截图；Web title/og/theme-color | Id/存储键/路径/包名/GitHub 地址保持 tiny-town；macOS plist 问题见 #29 |
| 26 | 2×2 地图逐格 reveal（地面/湖/网格 alpha；树石矿/路按序） | P1 | ⚠️ | `render/scene.go`/`ground.go`/`shaders.go`；`TestRevealOrderHelpers`/`TestSetMapAndRevealAndDayNight`；`v048_shots_test` 2×2 雪景冒烟 | **P1 已记录偏差**：树、石矿、路按 reveal 序过滤弹出，未做逐顶点 alpha（TS 是淡入）；需负责人接受或 8.2 补 |
| 27 | 新面板真窗口视觉验收（CJK 削顶、窄窗限高、中文内距、GoalBar pill） | P1 | ⚠️ | `cmd/v048_shots_test` 已出 `v048-city-report-zh.png`/`v048-chronicle-age3-zh.png`/`v048-resource-age3-zh.png`/`v048-hud-zh.png`/`v048-build-dock-*-zh.png`；样式钉值 `v048_style_test` | **P1 覆盖不全**：TradeDock offers、TileCard 新字段/升级、VillagerCard 工具架、三槽 LoadModal、GoalBar AGE III、800×720 窄窗未逐张真窗口截图目检（headless 行为测试已过） |
| 28 | Web 打包体积/显示名/图标/OG 复核 | P0 | ✅ | `Tent & Ember-0.1.0-web` 137.7MB；`game size` PASS raw 31.15/40MiB、gzip 9.98/12MiB；index title/og/theme-color #eaeaea、manifest、favicon/Asset 图标 | 首屏耗时在 v0.4.8 后未重测（#33） |

## C. 平台/工程/文档补充核对（README / DEVELOP）

| # | 项目 | 优先级 | 状态 | Go 证据 / 落点 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 29 | macOS 打包显示名/图标与 `Info.plist` 合法性 | P0 | ❌ | `Tent & Ember-0.1.0-macos_arm64/x64` 已产出、AppIcon.icns/二进制名正确、`--seed 42` 6s 冒烟无 panic | **阻塞**：NSGo v0.6.0 `cmd/nsgo/build.go` `plistHead` 对 `{{.Name}}` 未 XML 转义，`Info.plist` 的 `Tent & Ember` 裸 `&` 使 `plutil -lint` 失败；需上游修复/依赖升级或临时修补。已记 scratchpad |
| 30 | 基础交互/镜头/地形/落位提示/Esc/空格闸（README/DEVELOP 基线） | P1 | ✅ | `render/camera_test`（camera-anchors）、`input_test`、`placing_dock_probe_test`、`construction_test`、`hud_test`；`TestBuildHintTextBoxFits` | 拖拽 pointer capture 与触控板细节属 NSGo 载体差异（#32） |
| 31 | DebugBar 仅 DEV 展示（DEVELOP 约定） | P1 | ❌ | `ui/home/hud.go` 恒把 `DebugBar` 放进右列；`gamedebug` 只空操作 console，未隐藏 HUD 调试栏 | TS `HomeView` 有 `import.meta.env.DEV && <DebugBar>`；Go release 仍显示 FPS/三角形/draw + 季节/天气下拉。**P1：8.2 加门控** |
| 32 | 平台/载体差异与明确不迁项 | P2 | ➖ | 记录于计划/AGENTS/各文件头：localStorage→配置文件目录；照片下载→系统存盘框；无 DOM pointer capture；`?seed=`/`?load=` 启动直达不迁；`pages/assets`/`pages/map`/`bench`/`tech-preview`/TS 截图脚本不迁；音乐固定季循环、环境音听感 0.84 为 0.7×1.2 的用户调音 | 均为已接受载体差异；建议在最终发布说明汇总一次 |
| 33 | 完整 AGE III 2×2 性能/800×720/Web 首屏复测 | P2 | ⚠️ | P4.9 旧基线 48 draw/120fps；`render/v048_shots_test` 2×2 场景 smoke 日志 draw=18/103037 tris；Web size PASS | 缺 Go 侧「完整 AGE III 2×2 城市实机 draw≤150 / 60fps / 800×720 三行栏不压顶」新记录，及 v0.4.8 后 Web 首屏加载耗时复测；建议 8.2/8.3 补证据 |
| 34 | 中英文文案与 TS 逐条一致性 | P2 | ⚠️ | `i18n` `TestBilingualParity`（键集+占位符）、`TestDictionariesParity`、`TestBuildStringsCoverage`（23 建筑/24 落位因/四页/四作物/11 资源/12 科技）、品牌测试 | 仅验证 Go 内部两语种齐整与覆盖，尚未做与 TS `src/strings` 的逐键文本 diff；新面板截图目检部分覆盖（#27） |
| 35 | 文档/旧语料定位/遗留注释清理 | P2 | ⚠️ | `AGENTS.md`/README/计划已同步 7B.9；`docs/parity-v0.4.8.md` 本次重列 | 待清：计划 P7B.5 的 goal 顺序表述反了；`world/{trade,petition,upgrade,festival}.go` 仍有「暂不进 index.go」旧注释（实际已在调度）；旧 `seed-999-45d`/`seed-7777-45d-hoard` 场景注释/丰富度语义与 README 缺口表不一致（建镇/节庆/订单成功路径现由 `seed-999-age3-220d` 覆盖）；`scripts/trace.mjs` 含调试用 `TRACE_PLAN_ONLY` 分支 |

## P8.2 建议顺序

1. **P0** #29 macOS `Info.plist` XML 转义：先确认 NSGo 最新修复或做构建后修补/校验护栏，再重打 macOS 包并 `plutil -lint`。
2. **P1** #31 DebugBar release 隐藏；#11 音频 2.5s 切季 crossfade + 页面隐藏暂停；#26 reveal 逐顶点 alpha（或负责人明确接受弹出并降为 P2）；#27 补齐新面板真窗口中文截图（Trade/Tile/Villager/LoadModal/GoalBar/800×720）。
3. **P2** #33/#34/#35 证据与文档清理、旧语料注释修订。
4. 复跑全仓双模式测试、对拍 16/16、目标截图与打包体积门，更新本清单与计划。

## 签字记录

- 复核：Pi coding agent，2026-12-16（基于 `c1752ac`）。
- 负责人确认：**待签字**（签字后本行改为「已签字 · 日期 · 结论」，并更新计划 8.1 状态）。
