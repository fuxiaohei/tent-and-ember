# v0.4.8 Parity 清单（P8.1 重列，待签字）

对照对象：TS 参考实现 `../tiny-town` @ **v0.4.8（rev `354c5b9`）**。
本清单在 P8.1 评审时逐条签字；优先级为本轮建议（P0 必须在 RC 前闭环，P1 影响体验/需复验，P2 可记录后延）。

## v0.4.0 十二项（继承）

| # | 项目 | 优先级 | Go 落点 | 备注 |
| --- | --- | --- | --- | --- |
| 1 | 目标条 / 镇志 / 25 里程碑 | P0 | `internal/ui/home` GoalBar/GoalBar+ChroniclePanel; `internal/sim/milestones.go` | v0.4.8 已扩 AGE III 7 条与建城收尾目标 |
| 2 | 村民名片（六特质·心情·工具架·愿望） | P0 | `internal/ui/home` VillagerCard/TileCard; `internal/game/selection.go` | AGE III 加工具架加成来源行 |
| 3 | 离乡与迁入（门外客人答复） | P0 | `world/migration.go`; `ui/home` guests | 语料覆盖离乡/迁入/答复 |
| 4 | 节庆简盛办（盛办现价含金币） | P0 | `sim/festival.go`; `world/festival.go`; `ui/home` TownDock | 确认扣 3 食 2 柴 + 人均 1~1.5 金币 |
| 5 | 请愿 | P0 | `world/petition.go`; `ui/home` petition | 语料/单测覆盖 |
| 6 | 年景与过冬预估 | P0 | `sim/omen.go`; `world/readmodel.go` TownView | 鱼汛/鱼荒、秋雨、倒春寒、暖冬/严冬 |
| 7 | 组合订单 + 金币买货 | P0 | `sim/trade.go`; `world/trade.go`; `ui/home` TradeDock | 语料覆盖 deliverOrder/buy |
| 8 | 三张科技卡（AGE II） | P0 | `sim/balance.go`; `world/tech.go`; `ui/home` TradeDock | v0.4.8 扩为 12 张（见下） |
| 9 | 四种岛 | P1 | `sim/terrain.go`; 启动页地形选择 | 地图 golden 对拍 |
| 10 | 照片模式（取景/合成/保存） | P1 | `internal/game` photo; `ui/home` PhotoBar | 真窗口 `TestPhotoBarToggleAndPointer` |
| 11 | 环境音与节庆配乐 | P0 | `internal/audio`; `tools/bake-audio` | manifest 42 条，总增益已烘进 WAV |
| 12 | 存档/读档（自动+手动、旧档兼容） | P0 | `game/savestore.go`; `sim/save.go` | v0.4.8 加 `manual2` 三槽与可选新字段 |

## v0.4.8 增量

| # | 项目 | 优先级 | 验收 / 落点 |
| --- | --- | --- | --- |
| 13 | AGE III 完整线：拓土（`land1` 第二块地）与 2×2 分块地图/矿点 | P0 | `sim/parcels.go`/`deposits.go` + `world/expansion.go`；seed 3/cw 几何金样；语料 `seed-999-age3-220d` 覆盖 `land1`→新地建城 |
| 14 | 新材产业链：黏土/砖/金属/工具 + 采土场/采矿场/砖窑/工坊/石料场/石院居所/迁移者营地 | P0 | `sim/brickKiln.go`/`workshop.go`/harvest；`world` 生产/仓储；语料新建筑 8 项全出现 |
| 15 | 建筑升级：采石场→石料场（采石坑）、住宅→石院居所（双格）、伐木场→timber camp 兼容 | P0 | `sim/construction.go`; `world/upgrade.go`; 语料 `upgradeQuarry`/`upgradeResidence`/`upgradeLumberCamp` 成功 |
| 16 | AGE III 科技（8 常规 + `land1`）与商队科技卡 offers/AGE III 卖池 | P0 | `world/tech.go` RefreshOffer/BuyTech；`ui/home` TradeDock offers；语料 9 科技全买下 |
| 17 | 住址工具架与仓库补货小车（AGE III 加成 5/10/15%、每日损耗、9–18 点派车、48 格） | P0 | `sim/supplies.go`; `world/supplies.go`; 语料工具架填货/补货车可见 |
| 18 | 路网/交通换代：近道、石板路 1.2×计时、48 格物流、种植园载重 20、派工 60/40 加权 | P0 | `sim/roads.go`/`delivery.go`/`population.go`; `render` 行走计时；语料 `stone-roads` |
| 19 | 经济规则：维护分年龄、默认木 65/食 120、仓容 1200、节庆费用净速率 | P0 | `sim/consumption.go`/`festival.go`/`balance.go`；v0.4.8 语料对拍 |
| 20 | 趋势按生产消费净速率（整半点、死区 0.3/0.01、旧档平起步） | P0 | `sim/trend.go`; `world/consumption.go`; UI 三行资源栏 |
| 21 | AGE III 经验上限（20+10×常规科技）、25 里程碑、建城收尾条件与总结照片弹框 | P0 | `sim/experience.go`/`milestones.go`/`citygoals.go`; `ui/home` CityReportPanel；语料建城 `cityCompletedAt` 达成 |
| 22 | 下雪盖雪（整点 ±1%/3% 封顶 20%、逐件哈希、幼林/黏土豁免） | P0 | `sim/snowcover.go`; `world/snow.go`; 渲染雪盖；语料雪 0.2 与融雪 |
| 23 | 新界面/HUD：四页建造菜单、科技 offers 卡、地块/人物新字段、时间栏折叠、日夜/天气开关、天气钉住、三槽存档、新图标与双语 i18n | P1 | `ui/home`/`ui/start`/`ui/i18n`/`ui/icons`; 行为测试与真窗口截图复验（含 CJK 削顶） |
| 24 | 模型/音频增量：121 GLB、23 建筑三态、4 作物、240 村民姿势、42 音频 | P0 | `assets`/`render` 金样与 G2；`bake-audio` manifest sha |
| 25 | Tent & Ember 品牌适配（brand tokens、启动页、logo/favicon/Icon/og-card、展示名与 Web 元信息） | P1 | 启动页/物料截图；Id/存储键/路径/包名/GitHub 地址保持 tiny-town |
| 26 | 渲染显形：2×2 地图逐格 reveal（地面/湖/网格 alpha；树石矿/路按序弹出） | P1 | `render` `SetMap`/`SetReveal`/`SetDayNight`；**已知偏差**：树石矿/路为按序过滤弹出非逐顶点 alpha（待视觉复验决定是否打磨） |
| 27 | 新面板真窗口视觉验收（CJK 削顶、窄窗限高、存档按钮中文内距、GoalBar pill） | P1 | `TINY_TOWN_SHOTS=1` 真窗口截图目检 + 样式钉值测试 |
| 28 | Web 体积/首屏/音频与打包显示名/图标复核 | P0 | `nsgo build -target web -release` + `game size`（raw ≤40MiB / gzip ≤12MiB）+ 产物名 Tent & Ember |

## 待签字记录

- P8.1 评审：待定（本文件为 7B.9 收口后按 v0.4.8 重列的起点；签字后更新本行与计划 8.1 状态）。
