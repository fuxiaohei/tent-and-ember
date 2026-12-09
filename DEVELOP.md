# 开发说明

## 命令

```bash
npm install        # 依赖（缓存在项目内 .npm-cache/）
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
npm run params     # 重新导出参数表与世界生成的黄金值
```

验收三条：`typecheck` / `test` / `build`。开发时首页是 `/`，素材页是 `/assets.html`，压测页是 `/bench.html`。
CI（`.github/workflows/ci.yml`）在 push（`main` / `dev`）与 PR 上依次跑 `lint` / `typecheck` / `test` / `build`。

## 目录

```
src/
├── main.tsx                    入口：渲染启动页外壳（StartView）
├── styles/app.css              底色、字体、画布与工具栏
├── ecs/                        资源 / 服务 / 系统 / 调度（零游戏耦合）
├── strings/                    界面文案：字典 en.ts / zh-CN.ts、共用读数 format.ts、
│                               语种表与存取 lang.ts、当前语种 index.ts
├── ui/                         图标 / 图标分桶 / 资源图标 / 建筑图标 / 自绘下拉 / 季节选项 /
│                               天气选项 / 语种下拉 / SaveSlotRow（存档槽行）
├── pages/start/                启动页：外壳 / 新游戏 / 读档 / 小地图 / startState
├── pages/home/                 首页：外壳 / 工具栏 / 时间栏 / 目标条 / 镇志面板 / 资源栏 /
│                               人口栏 / 调试栏 / 建造坞 / 小镇坞 / 建造进度 / 头顶标记 /
│                               格子气泡 / 事件接线 / 场地标记 / 快照层 / 照片模式 / 地块卡 / 村民名片 / 村民头像 /
│                               天气选择 / 作物选择 / 读档弹窗 / 重新开始弹窗 / 建镇总结弹框 / 照片浮条
├── pages/assets/               素材页：AssetsView / assetQuery / 样式与入口
├── pages/bench/                压测页：BenchView / 样式与入口
└── game/
    ├── core/hex/               六边形地图：coords / grid / mapShape / tiles / coverage / reach /
    │                           roads / harvest / caravanPost / props / trees / rocks / fish /
    │                           tileSelection /
    │                           specimens / terrain 系列（词汇 / 配色 / 总装）
    ├── core/                   规则与数值：balance / random / math / gameTime / dayPhase / season /
    │                           weather / omen / resources / trend / consumption / tax / planting / experience /
    │                           milestones / construction / villagers / villagerAction / farm / sawmill /
    │                           smokehouse / petition / save / seed / mapName
    ├── world/                  世界状态：schema（资源登记）/ systems/（系统与顺序：
    │                           build/（time / place / upgrade）/ production/（fish / farm / gather /
    │                           timber / smokehouse）/ caravan / population / logistics / consumption /
    │                           planting / tech / trade / mood / milestones / festival / petition）/
    │                           view（快照类型）/ readModel（快照投影）/ restore（存档恢复）/
    │                           gameWorld（组装 / 存档）
    ├── models/                 几何与摆位（只产数据）：types / layers / README
    │   ├── kit/                公共零件：light / palette / primitives / shadow / fence / geometry / skin
    │   ├── parts/              组件：帐篷六件套（配色在 tentPalette）/ 图腾 / 旗 / 锯木机与木料 / 火 / 鱼 / 烟
    │   ├── buildings/          每座建筑一组 Style + Model + SiteModel，登记表 registry
    │   ├── fields/             田地：registry / bed / leaf / berryModel+berryStyle / cornModel+cornStyle
    │   ├── villager/           村民与驮驴：recipe / style / swatch / model / tool / cart /
    │   │                       caravanModel / donkeyModel / donkeyLoad
    │   └── nature/             场景物：treeModel / rockModel / roadModel
    ├── render/                 材质、场景与表现参数
    │   ├── 场景与相机          hexGridScene / assetScene / benchScene / cameraRig /
│   │                       scenePointer / sceneSelection / sceneGridLines / sceneStats
    │   ├── 场景分层            sceneGround / sceneProps / sceneSites / sceneFields /
    │   │                       sceneVillagers / sceneGuests / sceneFestival / scenePlacement / sceneWeather
    │   │                       （村民：走位 villagerMotion / 路线 villagerRoutes / 挂载 villagerWalker /
│   │                        行为 villagerWander / villagerJobs / villagerFestival / 类型 villagerTypes）
    │   ├── 材质与挂载          treeMaterial / lakeMaterial / swayMaterial / flagMaterial /
    │   │                       fireMaterial / smokeMaterial / shadow / buildingMount /
    │   │                       buildingBatch / mergedMesh / batchRegions /
    │   │                       villagerMount / donkeyMount
    │   └── 表现参数            terrainPalette / treeSeasons / dayTint / cloudLayout /
    │                           cloudShadows / precipitation / mapMask / lakeShimmer /
    │                           coverageOutline / confetti
    ├── audio/                  配乐与界面音效
    │   ├── score/              纯排曲：types / style（四季风格表）/ plan
    │   └── synth / music / sfx / ambience / engine / audioStore
    └── driver.ts               驱动层：世界 + 场景 + 循环 + 命令 / 事件（UI 唯一接口）
        driver/                 类型面（types）与选择读模型（selection）
        saveStore.ts            存档槽：localStorage 两个槽（手动 / 自动）的读写
        saveFile.ts             存档文件：JSON 导出下载与本地载入

assets.html                     素材页入口
bench.html                      压测页入口
public/                         favicon、字体（Baloo 2，OFL）、启动页背景图与 images/found-town/ 的建镇纪念图组
test/                           按 src 分层；跨层守卫（layers / params / golden / strings / driver）
                                在根目录，ECS 在 ecs/，世界夹具在 world/harness.ts 与 world/fixtures.ts，
                                驱动夹具在 driver/fixtures.ts
scripts/                        collect（参数与黄金值的收集）/ export（npm run params 的入口）
docs/params.json | params.md    自动生成的参数表；黄金值在 test/fixtures/golden.json
```

## 约定

- 游戏状态都在 `ecs/` 的 `Runtime` 资源里：驱动层填意图、每帧 `tick()`、从 `view()` 读快照；UI 不直接碰世界，`game/driver.ts` 是唯一接口，新玩法先加这里。页面用到的渲染类型（`CameraMode` / `SceneStats` / `WorldView`）也由 `driver` 转出，首页不 import `render/`；场景工厂 `createScene` 可注入。
- `core/` 只写纯函数，不依赖 three / DOM；three 只在 `render/`，统一从 `three/webgpu` 导入。
- 数值只住 `core/balance.ts`：时间流速与日历、每座建筑的建造时长与服务半径、地块规模与种子、每格树石数量、林地与石滩湖的构成比例。算法阈值（半径 / 噪声 / 盐值 / 评分）、表现时长、配色与几何留在各自模块；单位写进名字（`*GameSeconds` / `*Seconds`），派生值就地算。调参常量写在模块顶部并 `export` —— `npm run params` 靠模块导出生成参数表，私有常量不会进表。
- 分布数据（地形 / 树 / 石头）在 `core/hex/`，模型在 `game/models/`、颜色与材质在 `render/`；地图与素材页共用同一份数据。建筑造型原则见 `game/models/README.md`。
- 界面文案只住 `src/strings/` 的字典（`en.ts` 定类型，`zh-CN.ts` 逐键对应），组件不写字面量、只 `import { strings }`。`strings` 跟着当前语种走（`lang.ts` 把语种存浏览器 `tiny-town/lang`，不入存档，没存过按浏览器语言），切换即时生效；模块顶层不要读文案（读一次就钉在加载时的语种），要在 JSX 里读。语种下拉是 `ui/LangSelect.tsx`，时间栏与启动页各放一个。
- 启动页底部的版本号直接 `import { version } from '../../../package.json'`，升版本只改 `package.json` 一处。
- 季节与天气是表现层，不进世界状态；世界只存游戏时间。
- 声音在 `game/audio/`：`score/` 只产事件（不碰 AudioContext / DOM），`synth` / `music` / `sfx` / `engine` 才碰 Web Audio；audio 不引 `pages` / `strings` / `render` / `solid-js` / `three`。配乐是表现层，常量住 audio 模块顶部，不进 `core/balance.ts`。
- 页面底色 `#EAEAEA` 只在 `app.css` 定义，画布透明清屏。
- 右上角调试栏（FPS / 三角形 / 渲染调用 + 季节天气切换 + 素材页入口）挂在 `import.meta.env.DEV` 下，prod 不渲染；驱动层同时不给 `onStatsChange`，场景就不数帧。
- 相机固定 35° 俯角、45° 方位角；1× 一格对边 70px，缩放 0.5×–3×。
- 桌面优先，`body { min-width: 800px }`。
- 素材页（`assets.html`）收地面样张、建筑、田地、村民与图标墙；可见状态全写在 query（`asset` / `season` / `time` / `stage` / `crop` / `smoke` / `young`），读写在 `pages/assets/assetQuery.ts`。`young` 只对树林样张：同一批树缩到 45%、色阶提亮一档，看「长起来」的样子。侧栏最后的 Icons 底下按用途分四档（`asset=icons-<档>`：一般 / 资源 / 建筑 / 科技），选中一档右侧整块换成那一档的图标墙；分桶表在 `ui/iconCatalog.ts`，要覆盖 `ui/icons.tsx` 的全部导出。建筑那一档先摆 `ui/buildMarks.tsx` 的建筑图标（与建造菜单同一份：色块 + 深一档描边），再摆工地阶段图标。
- 压测页（`bench.html`）：三角形模式铺一张填满视口的细分面片（1 个 draw call），draw call 模式铺一屏方块（每个 12 个三角形）；逐档加量，每档采样 1.2s，低于 58fps 即停，再在末两档间二分两轮。混合页签拿这两条上限配 6 组（25 / 50 / 75 / 100% 同时吃满，加几何流、调用流各一条单边拉满），场景 = 地面 30% 三角形 + 4 组实例 40% + 独立网格 30% + 2 层透明叠加，每组 1.2s 给稳 / 吃紧 / 掉帧；上限记在 localStorage（`tiny-town/bench-limits`）。读数只对当前画布尺寸与像素比有效，页面会显示这两项；场景在 `render/benchScene.ts`，扫描与评估在 `pages/bench/BenchView.tsx`。
- `ecs/` 只有资源 / 服务 / 系统 / 调度：系统声明读写的资源与服务，调度按数组顺序跑；不提供实体 / 组件 / 查询 / 命令 / 事件。

## 常见改动

### 地图与地形

- 网格 / 地图：尺寸与种子在 `core/balance.ts`（`GRID_COLS` / `GRID_ROWS` / `DEFAULT_MAP_SEED`），帧与形状在 `core/hex/grid.ts` 的 `GRID_FRAME` 与 `mapShape.ts` 的调参区（`AREA_FRACTION`）；`?seed=` 解析在 `core/seed.ts`，名字按种子抽在 `core/mapName.ts`（词表固定 50 个）。
- 地形分布：石滩 / 湖的总格数、白地占比、每片林的大小在 `core/balance.ts`，半径与噪声在 `core/hex/terrain.ts` 顶部；颜色 `render/terrainPalette.ts`。
- 树 / 石头：每格几棵 / 几块与单体资源量在 `core/balance.ts`（`WOOD_PER_TREE` / `STONE_PER_ROCK`），单体挂在 `TreePlacement.wood` / `RockPlacement.stone`，格子合计 `tileResourcesOf` 在 `core/hex/props.ts`；砍掉一格用 `withoutTrees` / `withoutRocks` 换表、`tiles.withoutElement` 去元素，场景重画走 `setProps`。造型 `models/nature/treeModel.ts`（variant 0/1 松树、2 圆冠）/ `rockModel.ts`，幼树与场边树走 `buildTreeBatch`（风摆、换季变色）。
- 鱼：上限与恢复在 `core/hex/fish.ts`（cap 按 seed + 坐标定值，lake 100–200 / deeplake 翻倍），`FISH_PER_TILE` / `FISH_RECOVER_GAME_SECONDS` 在 `core/balance.ts`；`Game/FishRecovery` 每 2 游戏小时 +1 到 cap，变了才写，卡片显示 `当前/上限`。

### 时间与天气

- 时间 / 日历 / 昼夜：数值在 `core/balance.ts`（1s = 10min、5 天一季、08:00 开局），换算在 `core/gameTime.ts`，时段在 `core/dayPhase.ts`，光色 `render/dayTint.ts`。
- 照片模式：时段的取景代表时刻在 `core/dayPhase.ts`（`PHASE_CLOCK_SECONDS` / `clockSecondsOfPhase`），色调覆盖走 `driver.setClockOverride`（只换场景，世界 / 存档不动），截图走 `scene.capture`（先渲当帧、合页面底色 `--page-bg`），文件名与下载在 `pages/home/photoName.ts`，浮条 `pages/home/PhotoBar.tsx`（入口在工具栏相机钮）。
- 天气 / 云影 / 降水 / 湖面：天气以「过程」滚（每过程 0.5~2 游戏天、换季重开、切换落不规则时刻，`core/weather.ts` 的 `weatherAt`，种子推导不入档）；云影 / 降水 / 湖面在 `render/cloudLayout.ts` + `cloudShadows.ts`、`precipitation.ts`、`lakeShimmer.ts` + `lakeMaterial.ts`。
- 季节换色：`render/treeSeasons.ts` 与 `terrainPalette.ts` 的 `SEASON_GROUND_SHIFT`；换季时长 `core/season.ts` 的 `SEASON_FADE_SECONDS`。

### 资源与人口

- 资源与趋势：七项默认值在 `core/balance.ts`（`DEFAULT_RESOURCES`），种类 / 格式与 `?resource=` 覆盖在 `core/resources.ts`（`BASIC_RESOURCE_KINDS` AGE I 四项 + `AGE2_RESOURCE_KINDS` 木板 / 熏鱼 / 金币；木板由锯木厂产出，熏鱼由熏鱼坊产出，金币由商队交易产出）；仓储容量只算 `STORED_RESOURCE_KINDS`（不含金币），资源栏 / 趋势 / 存档仍按七项；栏在 `pages/home/ResourceBar.tsx`，AGE II 三种只在 `experience.age >= 2` 出现。
  数字是营地 + 仓库的合计；趋势比 1 游戏小时前的持有量（仓储 + 场内 + 锯木厂原料与产品 + 未卸货车 + 成熟田，`core/trend.ts`）；文本 1K 以下取整、以上按千进档（`1200` = `1.20K`）。
- 人口与消耗：默认值在 `core/balance.ts`（`DEFAULT_POPULATION`：人口 / 已上工 / 岗位），栏在 `PopulationBar.tsx`。住处占位读数 `WorldView.homes`（每座住处住几人 / 空几位，大营两格按主格一条、容量 8，大帐三格容量 12），Town 面板「人口」块与住处卡住户行共用。
  口粮与柴火的间隔、结算间隔在 `core/balance.ts`（`VILLAGER_MEAL_GAME_SECONDS` 12h / `VILLAGER_WINTER_MEAL_GAME_SECONDS` 8h / `VILLAGER_FUEL_GAME_SECONDS` 8h / 结算 `VILLAGER_MEAL_SETTLE_GAME_SECONDS` 1h），按小时摊份扣，只吃 `MealPlan` 里勾选的口粮（默认食物 + 鱼，熏鱼 1 条按 `SMOKED_FISH_MEAL_VALUE` = 3 份折算，抽取权重与扣账都按价值算；`core/consumption.ts` 的 `pickMealKind` / `consumeCycle`，随机序列由地图种子 + 结算时刻派生，`Game/SetMealPlan` 先把当帧的 `HostInput.mealChoices` 规范化写进 `MealPlan`）；维护费 `upkeepCostOf`（每座每天 1 木柴、每两座向上取整 1 石，只数建成含营地）同节拍摊 1/24，扣到 0 为止。`Consumption` 记上次结算的整点与结果，`Game/ConsumeResources` 排在送货之后，`WorldView.meal` 给营地气泡。
- 经验：规则在 `core/experience.ts`（`ExperienceState` / `settleExperienceHour` / `addExperience` / `grantExperience` / `experienceViewOf`），常量在 `core/balance.ts` 的「经验」节；`Experience` 随小时节拍结算（断粮 = 口粮没吃足、欠费 = 柴石都扣不到；断粮满 6 小时、欠费满 12 小时各扣 1），凌晨 4 点发 `EXPERIENCE_DAILY_GAIN`（出事的那天不发，`settledAt` 去重），放营地加 `EXPERIENCE_CAMP_GAIN`，市场落位与科技买下各加 `EXPERIENCE_UNLOCK_GAIN`。上限 `experienceCapOf(age, unlocks)`：AGE I 100，AGE II 从 `EXPERIENCE_AGE2_MAX` 起每解锁一项抬 `EXPERIENCE_UNLOCK_CAP`，AGE III 起平推 100（解锁项 `age2Unlocks` = 已落位的市场 + 已买下的科技；新纪元的上限规则加在这个函数里）；上限由世界状态派生、不入档：赠送走 `grantExperience`（先把解锁项写进世界再调，上限按此刻的解锁项现算），小时结算由调用方显式传，UI 按当前上限压暗，`WorldView.experience` 给人口栏经验条；旧档没有 `experience` 字段按初始态读，`SAVE_VERSION` 不变。
- 目标与镇志：十八张里程碑在 `core/balance.ts` 的 `MILESTONE_SPECS`（id / 纪元 / 经验 / 数量门槛，顺序就是引导顺序），判定、进度与选条在 `core/milestones.ts`（判定是 `JUDGES` 一张 `Record<MilestoneId, …>` 的表，数量读数 `COUNTERS` 判定与进度共用；`winter-stock` 只在冬 D1 判、`winter-clean` 只在春 D1 判，口粮份数 `mealStockOf` 与 Town 面板 Winter 列同口径）。达成由调度最后的 `Game/SettleMilestones` 送经验（reason `milestone`、带 `goal`）并记进 `Chronicle`（已达成清单 + `deliveries` / `trades` / `tradeValue` / `incidentAt` / `festivals` / `petitions` / `orders` 计数、`foundedAt` 建镇时刻与 `events` 大事记，分别由 `Game/DeliverResources` / `Game/TradeResources` / `Game/ConsumeResources` / `Game/HoldFestival` / `Game/SettlePetitions` / `Game/TradeResources` / `Game/DepartVillagers` 写）；存档字段 `chronicle` 可选，旧档按空镇志读、已满足的第一帧照常达成。`WorldView.goal` 给目标条（没放营地 / 下一条里程碑 / 本纪元收尾句 / 建镇后的「镇志」），`WorldView.chronicle` 给镇志面板（两列里程碑 + 「大事记」块：离乡 / 迁入每条一行「日期 · 文案」，新增条目由 driver 的 `chronicle-entry` 事件报给壳弹 toast），`WorldView.founded` 给建镇总结的数字。UI 在 `pages/home/GoalBar.tsx` + `ChroniclePanel.tsx`（人口栏与调试栏之间，点条开合，与底部面板互斥，Esc 收起）；建镇后点目标条改开 `ReportPanel.tsx`（随机纪念图 + 镇况 + 里程碑，升级成功由 driver 的 `town-founded` 事件立即弹一次）。
- 村民名片：`pages/home/VillagerCard.tsx` —— 人物块 `VillagerInfo`（48px 头像 + 名字一行，「住在 / 工作」键左值右两行、右侧建筑名可点、闲着显示「闲着」）两处复用：没开格子时点场景里的小人独立出一张卡（`VillagerCard`，与地块卡同槽位），地块卡里点名单上的人就地展开（名单下隔一条分隔线、名单行高亮）；再点同一个人 / Esc 收起。拾取在 `render/hexGridScene.ts`：非拖动的点击先把在场小人投到屏幕（`sceneVillagers` 的 `villagerPoints`，在屋的 `visible: false`），命中半径 18px 内最近的一个（纯函数 `pickVillagerAt` 在 `core/villagers.ts`），没点中才落到格子；选格与选人各一圈描边（可以同时在，人的那圈逐帧跟着走）。选人状态走 `driver.selectVillager` / `focusVillager` → `HostInput.selectVillager`（不入档；场景点人收格换独立卡、卡内点人就地展开不动格、换格收人），读数 `WorldView.selectedVillager`（`selectedVillagerOf` 映射住处 / 工作地的建筑），`villager-selected` 事件交壳（`changed` 语义同 `tile-selected`）。
- 特质与效率：六种特质在 `core/balance.ts` 的 `TRAIT_SPECS`（对口建筑 + 心情基准线，对口加成 `TRAIT_MATCH_BONUS` ×1.25；林场与伐木场同斧手），`traitOf` / `traitMatches` 在 `core/villagers.ts`（按外貌种子哈希等概率摇，同种子同结果、现算不入档）。效率在 `core/efficiency.ts`：`efficiencyOf` = 在岗（`arriveAt <= now`）工人系数和 ÷ 满编（缺员减产：1 人干 2 人岗是半速，满编时才满速），全组在途 / 空岗 0（人到岗才开工）。产量按效率乘有效工时（`gatherPointsBetween` / `gatherResource` / `stepTimber` / `stepSmoke` / `advanceFarm` 各带 `rate = 1`），施工速度不吃效率；派工「对口先上」（`idleVillagers` 的 `prefer`，施工岗同序）。名片加特质行（`strings.traits`）；效率不加读数 UI。
- 心情：每人一个 `mood`（0~100，开局 `MOOD_BASE` 60；入档，旧档缺字段按 60 读），基准线 `core/mood.ts` 的 `moodBaseOf`（特质 `moodBase` + 对当前工作对口 +10，生产岗与施工岗同口径，现算不入档）。吃饭落到人：`consumeCycle` 逐人记缺额（`MealResult.people`，合计恒等于 tally 的 `unfed` / `cold`），第几个人是哪个村民由 `mealPeopleOf` 的置换摇（与吃哪种的抽取分盐）；`Game/ConsumeResources` 每小时把「哪一拍、谁缺多少」写进不入档的 `MoodQueue`，`Game/SettleMood` 逐拍按 `moodHourOf` 结算（缺额小时 −6 × 两项比例可叠加，没缺的小时向基准线走 +2 / −1，再叠 ±`MOOD_JITTER` 的种子化抖动 `moodJitter`——同拍同人同结果，封顶 0 / 100）后清空。效率接心情：`moodRateOf` = 0.5 + mood/120 夹 0.5~1.25（生产系统传进 `efficiencyOf`），只作用于生产过程，建造、运货等恒 100%。档位 `moodBandOf`（开心 ≥ 75 / 平稳 40~75 / 低落 / 想走 ≤ 20）：挂进想走档就起离乡计时（见「居民与上班」的离乡），住处有人在想走档时头顶挂一枚「想走」小泡（`HeadMarker` `kind: 'leaving'`）、进档那一帧弹一次 toast（`strings.mood`），名片心情行档名 + 想走档一句「想离开了」。
- 节庆：一年一场，夏 / 秋随机那一季的 D4 18:00~00:00（`core/gameTime.ts` 的 `festivalSeasonOfYear` / `festivalAt` / `festivalDeadlineAt` / `nextFestivalAt`，季节按 `FESTIVAL_SEASON_SALT` + 年份从种子推导、不落档；数值在 `core/balance.ts` 的 `FESTIVAL_*`），AGE II 起才有这件事。Town 面板「节庆」块列盛办花费并「确认」：`Game/ConfirmFestival` 校验（AGE II、截止前、本场没确认过、资源够）后即扣账（每人口粮 ×2 + 木柴 ×1 先营地后仓库、营地金币 10，人头按确认那刻），单向不退；D3 24:00 截止（`festivalDeadlineAt`）。`Game/HoldFestival` 一场只结一次：截止没确认记 `missed`（AGE II 全镇心情 −10，AGE I 只留痕不罚），确认过的 D4 18:00 开席（心情 +40 clamp 0~100、经验 +4 reason `festival`、镇志 `festivals` +1，`grand-festival` 里程碑读它）。赶集：商队在场的节日当天卖价 × `FESTIVAL_MARKET_RATE`（`marketRateAt` 接 `tradeOfferOf` 的 `priceRate`，向上取整；TradeDock 挂「赶集」标）。画面与声音：办成的当晚把人聚到**节庆中心**欢呼 —— 落格 `core/hex/festivalTile.ts` 挑营地旁的空地，`festivalSpotsOf` 定站位（中心 1~3 圈空格、每格 3 人、不站建筑格 / 树石格 / 水里），`sceneVillagers` 的 `setFestival` 沿路按上工速度走过去、到位换 `cheer` 举手踊（推车的跑完这一趟再说），散场沿路走回自己的工作或居住建筑；摊场是 `models/buildings/festivalCenterModel` 的礼物塔 / 灯串（灯笼带亮光、彩旗彩带吃风）/ 烟花架（素材页可看，`render/sceneFestival.ts` 挂载，开席从地里长出、散场缩回各 1.2 秒，当晚每 2 秒一发 `confetti` 的 `firework` 烟花），配乐切节庆版（`audio` 的 `setFestival`：同季风格加速、打击更密）；`Festival`（`confirmedFor` / 上一场时刻与结果）入档，`WorldView.festival.holding` 按「时刻 + 确认」现算（读档落在当晚照常）。toast：节日的前一天早上没确认提醒「明天是 …」，结果报开席 / 没办两条（`strings.festival`）。
- 请愿：村民隔一阵提一个愿望 —— 进池筛 / 摇人摇题 / 实现判定 / 落空时机都是纯函数（`core/petition.ts`，提出节点 `petitionNodeAfter` 卡 09:00），数值在 `core/balance.ts` 的「请愿」节。一条且只有一条：营地建成次日 09:00 提第一条（老档顺到下一个节点），了结满 `PETITION_GAP_GAME_SECONDS` 6 天后的下一个 09:00 提下一条 —— 循环 7~9 天、一年 20 天下来 2~3 条。愿望四类按「地图种子 + 提出时刻」摇人摇题（`petitionOf`，同种子同结果）：`building` 当前纪元可建且镇上没有的每座各一条（菜单表 `BUILD_MENU` 与 BuildDock 共用）、`smoked-fish` 没勾进口粮且有存货、`festival` AGE II 起 2 天内有节且没确认（一年只开一次窗）、`corn` 买了 Corn 且有种莓果的园；池子空这一期空着。`Game/SettlePetitions` 了结：实现（`petitionFulfilled` 四条判定）给经验 +6 reason `petition`、全镇心情 +5、镇志 `petitions` +1；到点没实现落空（`dueAt` 3 天），`festival` 愿望那场没确认当场落空（`petitionFallAt`，不等 `dueAt`），落空只罚提的人心情 −10（人不在了跳过）。`Petitions`（`current` / `nextAt` / 最近了结一条）入档，旧档按没愿望读、`SAVE_VERSION` 不变。显示三处：目标条第二行「Cora 想要：熏鱼坊 · 还剩 2 天」（`WorldView.petition`）、提的人住处头顶愿望小泡（`HeadMarker` `kind: 'wish'`）、名片「想要」一行（`selectedVillagerOf` 的 `wish`）；提出 / 实现 / 落空各一条 toast（`strings.petition`）。
- 年景：一年一个，只在所属季生效（`core/omen.ts` 的 `omenOf(mapSeed, year)` 按「种子 + 年」摇、不入档；倒春寒 = 春、鱼汛 / 鱼荒 = 夏、秋雨连绵 = 秋、暖冬 / 严冬 = 冬，冬季两种摇号权重加倍合计一半），数值在 `core/balance.ts` 的 `OMEN_*`。效果只乘当季：倒春寒作物生长时间 ×1.2（`advanceFarm` 的 `growTime`）、鱼汛 / 鱼荒鱼恢复速率 ×1.5 / ×0.7（`recoverFish` 的 `rate`）、秋雨连绵木石采集 ×0.8（`gatherResource` / `stepTimber` 的 `rate`，渔场不管）、暖冬 / 严冬柴火 ×0.7 / ×1.3（`fuelRateOf` 同一档喂 `consumeCycle` 实扣与 `dailyConsumptionOf` / `winterConsumptionOf` 的预估）。年景带天气配比（`weatherAt` 在年景那一季换表）：倒春寒的春雪、鱼汛的阴雨、鱼荒的烈日、秋雨连绵的连阴雨、暖冬的少雪、严冬的多雪；硬规则冬天不下雨、雪只在冬与倒春寒的春。预告提前一季换季 toast（「入秋了 · 今年冬天：严冬」，跨年报「明年春天」），第 1 年开局早上补报；Town 面板小字常驻年景（生效中标注），暖冬 / 严冬那年冬列标注且预估跟着变。`WorldView.omen` 交「年景 / 属季 / 生效中」；调试栏天气下拉改「自动 / 四档固定」。

### 建造与道路

- 建造：时长、半径、岗位、仓储与费用在 `core/balance.ts` 的 `BUILD_SPECS` 一张表；规则、阶段与查询在 `core/construction.ts`（`SITE_STAGES` / `buildBlock` / `placeBlock` / `buildCostOf` / `coverageRadiusOf` / `jobSlotsOf` / `storageCapacityOf`，`startedAt = null` 表示还在等人），范围在 `core/hex/coverage.ts`，可达在 `core/hex/reach.ts`（水 / 林 / 石滩都过不去，读当前格子表）。
  `placeBlock` 依次判地形 / 占用 / 相邻（`adjacent`：建筑隔一格，田不算）/ 可达 / 费用（`canAfford`，不够返回 `resources`，界面弹 `Not enough resources`），`Game/PlaceBuilding` 通过后用 `spendResources` 从营地与仓库扣费。
  世界入口是 `input.place`（`PlaceRequest`）；落地时顺带铺路（`core/hex/roads.ts`，同距先接建筑；`shortestWalk` 在 `reach.ts` 共用），工人上班走 `roadPath`，每格 `VILLAGER_TILE_GAME_SECONDS` 换算到岗；路段 `RoadLink` 记进 `Roads`，泥痕在 `models/nature/roadModel.ts`；采完的格用 `tiles.withoutElement(coord)` 换表。三态几何登记在 `models/buildings/registry.ts`。
  渔场是唯一落水上的：可达看岸格，接路第一段跨上岸、泥痕不下水。加一座建筑：`PLACEABLE_BUILDINGS` + `BUILD_SPECS` + `ui/buildMarks.tsx` 的 `BUILDING_MARKS`（素材页 Icons · Buildings 也读这张表），要地形条件就加 `elementAround` 与 `BuildBlock` 原因，要收费就写 `cost`。
- 商队出现点：市场落下的同趟在地图边缘挑一格立旗标（`core/hex/caravanPost.ts` 的 `caravanPostOf`：贴边、非水面、非田格、不占不贴工地，候选先比能不能一路空地走到市场，再比无树无石、格心离市场最近，同距取 `cells` 行序），挑定进存档（`GameSave.caravanPost` 记格子 + 落成时刻 `placedAt`，旧档有市场按规则补）不再挪；档里的格子走不到市场就在读档时重挑一个（落成时刻不变）。那格顺手铺一条直通市场的土路（`Game/PlaceBuilding` 里 `roadTo`，旧档读档补），`placeBlock` 按「occupied」拦、`farmSlots` 不给种田，地块卡标「Caravan post」，场景把旗标并进工地流画（`SiteOnIsland.building` 是 `BuildingId`）。
- 商队来访：规则与时刻换算在 `core/caravan.ts`（春 D2 10:00 出场、出场当天 18:00 扎营、秋 D4 16:00 收摊，数值在 `core/balance.ts` 的 `CARAVAN_*`；春 / 夏落成的市场落成次日 10:00 补一场（次日入秋不补），秋 / 冬等下一年）；`world/systems/caravan.ts` 的 `Game/UpdateCaravan` 在出场时刻建当次行程 `CaravanTrip`（年 / 出场时刻 / 落脚格 / 路线定死，落脚格按「种子 + 年份」抽，`caravanRestTileOf`）、走完清掉，位置一律 `caravanVisitAt` 按时刻现算，`WorldView.caravan` 交阶段 / 进度。队形与走位在 `render/sceneCaravan.ts`（走动 / 歇脚 / 扎营 / 回程四段，素材复用 `caravanModel` 的三套），商队驻扎时市场头顶常驻一枚金币标记（`HomeView` 的 `home_trade`，与满仓 / 暂停标记同套小圆泡，无文案）。
- 交易（资源换金币）：价目与卖单在 `core/balance.ts` 的 `TRADE_SPECS`（一步多少 + 估价带），`core/trade.ts` 的 `tradeOfferOf` 按「种子 + 年份」摇本次清单（一次 6 种，池子大了 n 选 6）与带内整数价；成交在 `world/systems/trade.ts` 的 `Game/TradeResources`（整单一次换，扣货先营地后仓库、金币进营地，价永远比一步的量小，成交金额累进镇志 `tradeValue`）。`WorldView.trade` 交锁因（`no-market` / `no-caravan` / 解锁）与清单；UI 在 `pages/home/TradeDock.tsx`（AGE II 后 Build 右侧的 Trade 按钮：锁着点给提示药丸，商队驻扎时解锁，面板分「卖出 / 买入」两页，各整步选、一次确认）。
  买入四行是四种基本货（`core/trade.ts` 的 `buyOfferOf`，一步的量与卖单同，价 = 卖价上限 × `TRADE_BUY_RATE` + `TRADE_BUY_MARKUP`，一次来访不变、赶集不加价、恒高于卖价上限），`Game/BuyResources` 整单一次成交（金币先营地后仓库扣、货按「营地 → 各仓库」放，金币不够 / 全城放不下整单都当没点，放不下时面板提示「仓库满了」）；买入金额也累进 `tradeValue`，但「第一笔交易」仍只数卖单。
  订单：每次来访一张组合单（`core/trade.ts` 的 `tradeOrdersOf`，池里按种子排序取前 2~3 项），每项的量 = 该货静态日产（`balance.ts` 的 `DAILY_OUTPUT`）× 8~15 天折整步，一口价 = 各项卖价上限 × `ORDER_PRICE_RATE` 合计；订单行「成交」钮一键交割（`Game/DeliverOrder`：货从仓储扣、先营地后仓库，一口价金币当场面清，货不够 / 已交割当没点），普通卖单与订单无关。交割发一次经验 +5（reason `order`、变动带整组货名）与镇志 `orders` +1。死单不进池（`orderPoolOf`：产得出或有货才收），商队到场那刻摇一次写进 `Orders`（`{ orders, done }`，生命周期跟来访走：到场摇、走完清，入档只为读档不丢交割，中途读档没订单就补摇）；显示在交易下方、科技上方的「订单」块（货品胶囊 + 金币数字 + 成交钮）。卖单下方科技区读 `TECH_SPECS`（三张都能买）：`Tree planting` 扣 100 木 + 30 金币、`Corn` 扣 100 食物 + 30 金币、`Taxation` 扣 80 金币（`world/systems/tech.ts` 的 `Game/BuyTech`，付不起 / 已买过当没点，买下送经验并抬 AGE II 的经验上限）。买下的卡从科技区移除，剩下的卡原位留着（继续能买），没有卡剩下才整区收起；`Tech` 存已买清单与税收上次结算的正午。`Taxation` 之后每天 12:00 按人口结算税收（`Game/SettleTax`，规则在 `core/tax.ts`：每 5 人 2 金币、余数不收、金币进营地）。
- 小镇：`pages/home/TownDock.tsx` —— 营地一建成就有，Build 左侧的 Town 按钮；面板里是食物选择：按纪元列行（食物 / 鱼，AGE II 加熏鱼）带图标与库存，只吃勾选的、至少留一种（关最后一种禁用，按列出来的行算），熏鱼行标 `1 = 3 food` 与折算说明只在 AGE II 出现；选择走 `driver.setMealChoices` → `MealPlan`（存 `GameSave.mealChoices`，旧档缺省默认），`WorldView.mealChoices` 回读。下面还有 Consumption 块：每天（按当前季节）与过冬（不在冬天按整冬 5 天，冬天按含今天的剩余天数）的 口粮 / 木 / 石 预估 —— 数值来自 `core/consumption.ts` 的 `dailyConsumptionOf` / `winterConsumptionOf` 与 `core/gameTime.ts` 的 `winterDaysLeftAt`，经 `WorldView.town` 交给面板，建筑数只数建成的。与 Build 菜单 / Trade Dock 互斥（`HomeView` 的 `openDock`），Esc 收起。
- 营地升级：条件在 `core/construction.ts` 的 `campUpgradeBlock`（已建成、`experienceCapOf(1, 0)`、付得起 `CAMP_UPGRADE_COST`、六邻有空位），候选 `annexCandidates`（非水面 / 无树石 / 无工地 / 无田）；`HostInput.upgradeCamp` → `Game/UpgradeCamp` 重判后挑附属格、扣款、`upgradeExperience`（归零、age 进一位）、加 `CAMP_UPGRADE_POP` 人、主格换 `grand-camp` 并记 `BuildSite.annexes`。附属格都被 `siteCovers` 算占用，`isCampBuilding` 是营地类分流入口，`annexYawAt` 统一渲染与门口方位；上限按 `experienceCapOf(age, unlocks)`，旧档 `age` 缺省 1。
- 建镇（大营升大帐）：条件 `greatCampUpgradeBlock`（大营建完、经验满 `EXPERIENCE_MAX`、付得起 `GREAT_CAMP_UPGRADE_COST`、已有附格紧贴的第三格空 / 平 / 走得到），`HostInput.upgradeGreatCamp` → `Game/UpgradeGreatCamp`：保住 `annexes[0]`，在它两侧的第三格里按「种子 + 时刻」挑一格，扣款、`upgradeExperience` 进 AGE III、镇志记 `foundedAt`、主格换 `great-camp`（三格 12 床）、`CAMP_UPGRADE_POP` 人；随后由 `town-founded` 事件弹总结弹框。大帐的三格按 `annexes` 本地格序摆正：第一格对主格 +X，第二格再顺时针 60°；旧档的单格 `annex` 读档归一成 `annexes: [annex]`。
- 工作时段：每座建筑在 `BuildSpec.workHours` 配（左闭右开，`start > end` 跨零点，`start === end` 不工作，缺省 `DEFAULT_WORK_HOURS` 8~18）；`workHoursOf(building)` 是唯一读取点，采集速率、种植园采摘、发车窗口、工人出没都读它，换算在 `core/gameTime.ts` 的 `isWorkHour` / `workSecondsBetween`。住户闲逛走 `VILLAGER_DAY_START_HOUR` / `VILLAGER_DAY_END_HOUR`，施工班不受作息约束。
- 生产建筑暂停：`BuildSite.paused` 随存档（旧档按未暂停读）；`HostInput.sitePause` → `Game/SetSitePause`（排在 `Game/AssignJobs` 前）。
  `Game/AssignJobs` 先把暂停场里没在途车的人退回闲人、再跳过暂停场补人；`Game/GatherResources` 跳过暂停 / 没工人的场，`Game/DeliverResources` 不再发新车（在途送完），`advanceFarm` 按 `paused` / `staffed` 不采不补种；画面在 `sceneVillagers` 的 `backHome` 模式走回住址。

### 生产与送货

- 采集（伐木 / 采石 / 渔场）：`core/hex/harvest.ts` 按建筑查 `GATHER_SPECS`（资源、白夜速率、目标元素、每格产量、采完怎么抹），`Game/GatherResources` 在 `Game/AssignJobs` 之后跑，没变化不写。世界资源 `Harvests` 每座一条（`SiteHarvest.lastAt` 记上次结算）；场地容量 `GATHER_CAPACITY = 100`，一格只归一座场（`claimed`）。渔场 `order = fullest`、`isTarget` 看 `fish`，采完把该格鱼写 0（`emptiedFish`）；落水格、人站岸上的落脚格由 `accessTileOf` 给出，铺路 / 运距 / 站位 / 推车起点都按它算。
  冬天 `GatherWorld.frozen` 停捞、`gatherPointsBetween` 跳过冬天，春天自动重挑。采石场用 `tileStoneOf` / `withoutRocks`；树消失走 `render/sceneProps.ts` 的 `setTrees`，石头走 `setRocks`。卡片 `inventory` / `gathering` 与满仓图标在 `driver.ts` / `HomeView.tsx`（`fullMarkers`）/ `TileInfoCard.tsx`；`GATHER_SPECS.exhaustible` 的场（伐木 / 采石）挑不到目标时 `HarvestView.exhausted` 为 true，卡片状态行给红色提示，场地头顶各挂一枚只带图标的小泡（多座采空同时显示），渔场会回补不算。
- 伐木场升级：买到 `Tree planting` 后，建成的伐木场卡片多一颗 `Upgrade to Timber camp`（`lumberUpgradeBlock`：要建完、边上有一个空格），点了走 `Game/UpgradeLumberCamp` —— 和营地升级同一套：按「种子 + 时刻」挑一个附属格、`building` 换 `timber-camp`、`startedAt` 重置重走两段施工（`BUILD_SPECS['timber-camp']` 与伐木场同规格），`workers` / `paused` 不动，施工期间不产木头。附属格从 `lumberAnnexCandidates` 里挑（`freeNeighbors`：地图内、非水面、无田、无建筑 / 工地、非商队旗标格；树石格也算，优先挑不带树石的，落在林子上时清掉那格的元素与树）。采集规格 `GATHER_SPECS` 里 `timber-camp` 与 `lumber-camp` 共用 `LUMBER_GATHER`，锯木场的邻接判定认这两座（`isLumberBuilding`）。
- 植树：建成的 timber camp 每 5 个生长期日种一格新幼林（`PLANTING_INTERVAL_GAME_DAYS`），每格按疏林 8 / 密林 12 个生长期日长成（`PLANTING_SPARSE_GAME_DAYS` / `PLANTING_DENSE_GAME_DAYS`），两套计时互不影响；冬天不长也不种（`core/planting.ts` 的 `growableSecondsBetween`）。选格权重 = 开局长树概率 `COVER_CHANCE` × 1/距离，只在覆盖半径内、没有建筑 / 田 / 旗标 / 土路 / 树的格子里挑。幼林按 `YOUNG_TREE_SCALE` 缩小摆进 `props`、木头 0、不写地面元素（砍不到），成熟那帧换回原尺寸与真实木头并补 `dense-forest` / `sparse-forest`（`Game/GrowPlantings`）。`Plantings` 每座营地一条（同时在长的几格 + 下一格计时），`WorldView.plantings` 给地块卡的 `Young trees` 进度条读进度。
- 锯木厂：`core/sawmill.ts` 的 `stepTimber`（工作时段 3 小时 1 块、其余 6 小时，每块吃 2 木；产品封顶 `GATHER_CAPACITY`，原料 `SAWMILL_RAW_CAPACITY = 20` 独立记账；断料 / 满仓不攒 `progress`）；补料来源读 `core/hex/delivery.ts` 的 `pickStockSource`（原料 < `SAWMILL_FETCH_AT` 时找余额 > `SAWMILL_FETCH_AMOUNT` 的最近仓储搬一车，搬入即扣）。`Sawmills` 每座一条（`progress` / `sendAt` / `lastAt`），`Game/ProcessTimber` 排在采集后、送货前，暂停 / 没工人停产；产品走 `Game/DeliverResources` 的 `plank` 族。卡片原料 / 产品两行（`inventory.raws` 里一条木头）。
- 熏鱼坊：`core/smokehouse.ts` 的 `stepSmoke`（工作时段 3 小时 1 条、其余 6 小时，每条吃 1 鱼 + 1 木；产品封顶 `GATHER_CAPACITY`，原料 `SMOKEHOUSE_RAW_CAPACITY = 20` 木头 / 鱼各一份独立记账；断料 / 满仓不攒 `progress`）与 `pickFetchKind`（这一趟补哪种：低于 `SMOKEHOUSE_FETCH_AT` 且有来源的里挑存量最低的，平手先木后鱼），来源同样走 `pickStockSource`。`Smokehouses` 每座一条（`rawWood` / `rawFish` / `stored` / `progress` / `sendAt` / `lastAt`），`Game/ProcessSmokehouse` 排在采集后、送货前，暂停 / 没工人停产且不补料；一趟只搬一种原料，另一种下一 tick 再判。产品走 `Game/DeliverResources` 的 `smoked-fish` 族。卡片三行：木头 / 鱼 / 熏鱼（`inventory.raws` 两条 + 产品行）。
- 种植园：`core/farm.ts` 管六格轮种（`FarmField` / `PlantationFarm`，18h 成熟，产量与采摘速度按作物查 `CROP_SPECS`：莓果 30~60 / 工作时段 4/h，玉米 45~90 / 6/h），`Plantations` 每座一条，`Game/GrowPlantations` 在 `Game/AssignJobs` 之后；食物先进 `stored`，由 `Game/DeliverResources` 接进同一套 `Carts`（`kind = 'food'`，第二个工人推车）。冬天成熟 / 在采的田冻成 harvested、未熟的停长，场里存货照常发车；田格进 `WorldView.fieldSlots`，`placeBlock` 用 `field` / `no-fields` 拦建造。几何在 `render/sceneFields.ts`，四茬来自 `models/fields/registry.ts`（按田的作物查 `FIELD_OF_CROP`），卡片与 `TileSelection.field` 读 `FarmFieldView`（每格田记自己这一茬的 `crop`，文案 `strings.tile.cropType`）。每座园另记 `crop`，只管以后新种的田：买下 `Corn` 科技后地块卡的 Crop 行换成下拉（`pages/home/CropSelect.tsx`），命令走 `driver.setPlantationCrop` → `Game/SetPlantationCrop`（没买科技不生效）；玉米的数值是莓果 × `CORN_MULTIPLIER`。
- 送货与仓储：`Game/Storage`（`StoreState`：营地一份 + 每座仓库一份 + 1 小时前合计，容量在 `BUILD_SPECS.storage`，`core/resources.ts` 的 `storeResource` 夹容量，只算 `STORED_RESOURCE_KINDS` 的货物）、`Game/Carts`（`core/hex/delivery.ts` 的 `CartTrip`：出发 / 到货 / 回场与 `dest`），`Game/RegisterWarehouses` 给新仓库补空库存；`Game/DeliverResources` 排在 `Game/ConsumeResources` 前，`pickStoreForCart` 挑最近且装得下的仓储，只在出发场的工作时段发车。
  门槛在 `CART_LOAD..CART_LOAD+2` 随机（`cartDepartThreshold`，发完重抽，`sendAt` 随档），一车 `CART_LOAD`；空位先用 `storeOptionsWithInFlight` 预留，两族按 `cartQueueOrder` 随机序先到先得，塞不下的退回场里（可短暂超 `GATHER_CAPACITY`）。场景按 `SiteView.cart.dest` 的进度沿折线摆推车的人（`buildVillagerCart`）；采集目标格用 `SiteView.harvest.target`。

### 居民

- 居民与上班：营地与居住营地各住 `VILLAGERS_PER_HOME` 个（`BuildSpec.housing`），住处落成那一拍由 `Game/GrowPopulation` 按「地图种子 + 住址格」长出一批（只在刚落成那拍长，被离乡走空的住处不补满、补人归迁入节拍；id 从现存最大 +1 起不撞号），名字全局不重（`core/villagers.ts`）；空位是住址周围走得过、没盖东西的邻格（`homeSpots`，按 `HomeSpots[]` 分组，人名单 / 建筑 / 格子表变了才重算）。闲逛 08:00~18:00（`villagersOutAt`，快照 `villagersOut`），工人出没按各自 `SiteView.workNow`；门口由 `homeDoor(home, building, annexes)` 给朝向，背门出、正门进，直线不穿帐篷。
- 离乡：心情挂进想走档就记 `Villager.leavingSince`（`Game/SettleMood` 落 / 清，已记就续着、回升清 `null`），挂满 `VILLAGER_DEPARTURE_GAME_SECONDS` 48 游戏小时后第一个 08:00 走人（`world/systems/migration.ts` 的 `Game/DepartVillagers`，排 `Game/SettleMood` 之后）。只走居住营地的（营地 / 大营不走、也不挡队列）；每天至多走一个 —— 挂得最久的先走（平手 id 小），到点没轮到的 `leavingSince` 顺延一天（拍点退到明天 08:00）。走了移出 `Villagers`、把岗位上的名字一并摘掉（空岗由 `Game/AssignJobs` 下拍补），镇志 `departures` +1、`events` 追加一条 departure，toast「<名字> 离乡了」。
- 迁入：春 D2 / 秋 D4 的 08:00，商队旗标在档、有空位就来一波人（`Game/ArriveVillagers`，人数按缺人摇 `core/villagers.ts` 的 `arrivalCountOf`、封顶空位；名字 / 外貌按预分 id 走 `guestOf`，拒绝不消耗 id），从入口点沿路走到中心等答复 —— 客人态：不计人口 / 不吃喝 / 不参与离乡，`Arrivals` 入档。中心挂「新人」小泡（`HeadMarker`），营地 / 大营 tileinfo「门外新人」块列「名字 + 特质」与两颗钮（全收 / 全退，`Game/SettleGuests`）；24 游戏小时（`GUEST_WAIT_GAME_SECONDS`）没答复自动请回。收下按「空位多的先」填进住处、id 从现存最大 +1 起、镇志各记一条 arrival、toast「<名字> 来镇上了」；请回 / 超时掉头走回入口点，什么都不留。
  `Game/AssignJobs` 按 `idleVillagers` 取闲人、从住址走路网算 `arriveAt`（上班 `VILLAGER_WORK_WALK_MULTIPLIER` 2×），满员才写 `startedAt`，先到的藏进工地等（快照 `working`）；施工班不受作息约束。上班首段沿自家外圈（`homeRingWalk`）到路网。走位在 `render/sceneVillagers.ts`。
- 村民动作：待机 / 走路 / 推车 / 伐木 / 采石 / 钓鱼 / 摘果 / 建造八套姿态在 `render/villagerMount.ts`（全身几何在 `models/kit/skin.ts` 合成蒙皮、绑成一副骨头，整具人一个 draw call；工具挂右手小臂），驮驴动作 `render/donkeyMount.ts`（站 / 走 / 趴三套姿态，趴姿是驻扎的驴；蒙皮与村民同一套，整头驴一个 draw call）；伐木场白天按 `harvestVillager` 留一个工人站 `harvestSpot`，状态机 `toChop` / `chop`，只做动画。素材页样张在 `core/hex/specimens.ts`（`buildVillagerSpecimens`，一个动作一张，推车那张只站一个人）。

### 文案与语种

- 加文案：在 `strings/en.ts` 加键，`zh-CN.ts` 跟着补一条（`satisfies Strings`，漏了类型检查就报）；与语种无关的读数（时钟 / 缩放 / 进位）放 `strings/format.ts`，两份字典共用。
- 加语种：`lang.ts` 的 `LANGS` 加一行与自称，`strings/` 加一份字典并在 `index.ts` 的 `DICTIONARIES` 登记。

### 声音

- 四季配乐：风格表在 `game/audio/score/style.ts`（BPM / 调 / 进行 / 动机 / 曲式 / 音域 / 乐器 / 混响）；排曲在 `score/plan.ts`（seed + 季 + 年 + 段序号 → 64 小节）；播放器 `music.ts` 按小节排 AudioContext 时间轴。
- 音效：`sfx.ts` 的提示表 `UI_NOTES`（正常 + 气泡静音，异常 / toast 才响）、建筑选择表 `BUILDING_SELECT_CUES` 与 `cueForNotice`；`engine.ts` 管 music / sfx 两条总线、解锁、页面隐藏与 dispose；`audioStore.ts` 存 `tiny-town/music` / `tiny-town/sfx` 两个开关。
- 环境音：鸟 / 虫 / 雨 / 风 四层，目标音量表 `ambience.ts` 的 `ambienceLevels(时段, 季节, 天气)`（纯函数），合成层挂 sfxBus、`engine.setAmbience` 喂（`HomeView` 每帧给时段 / 季节 / 天气，元组没变不重排），1.6 秒淡入淡出，不进 `audioStore`。
- 时间栏两颗开关在 `TimeBar.tsx`；`HomeView` 只喂季节 / 年 / seed、提示 cue 与建筑 id。加音效先加 cue 与映射，再在 `HomeView` 的 `showBubble` / `pumpToast` / `tile-selected` 接。

### 素材与表现

- 建筑素材：每座 `models/buildings/<x>Style.ts`（布局）+ `<x>Model.ts`（造型）+ `<x>SiteModel.ts`（建造中），登记表 `registry.ts`；共用底座 `foundationModel` + `foundationStyle`。各家的特殊件：
  - 营地 / 大营：`camp*` / `grandCamp*`，火光在 `render/buildingMount.ts`
  - 伐木场：`lumberCamp*` + `parts/lumberWood` / `parts/sawmillModel`，帐篷用 `tentModel` 的 `work1`
  - 伐木场升级（植树）：`timberCamp*`，两格 —— 厂房那格整个借 `lumberCampModel.pushLumberCamp`（一格不变），另一格是育苗床 / 拌土的案子 / 苗捆 / 水桶 / 支着桩的定植坑；建造中同 `timberCampSiteModel`（空木框 + 台面搭好、家什没摆的案子）
  - 木材厂：`sawmill*`（精致帐篷 + 锯木台 / 木牌 / 原木堆 / 板堆），树比别家多
  - 仓库：`warehouse*`（大号工作帐篷 + 货箱 / 木桶 / 麻袋）；1 岗位、自己存 1000 点，工人白天在仓库边待机（`sceneVillagers` 的 `staff`），入夜进屋，收货不等他到岗
  - 市场：`market*`（小货摊 / 招牌小旗 / 火堆 / 果箱与藤筐）
  - 商队出现点：`caravanPost*`（旗杆 + 琥珀黄旗 / 小石堆与标石），只有建成态，不进可放置列表
  - 采石场：`quarry*`（石料垛 / 待劈岩块 / 碎石）
  - 渔场：`fishery*`（湖上木台 + 帐篷 / 渔网架 / 晒鱼架 / 鱼箱），地基 `fisheryFoundationModel`
  - 熏鱼坊：`smokehouse*`（熏炉 / 熏鱼架 / 烧鱼堆 / 鱼箱与陶罐），烟在 `parts/smokeModel`（鱼是 `parts/fishModel`）+ `render/buildingMount.stepSmoke`（游戏跟 `paused`，素材页 `smoke=play|stop`）
  - 居住营地：`residence*`（主帐 + 小帐 + 晾衣绳 / 火塘 / 水桶 / 长凳）
  - 种植园：`plantation*`（苗圃帐篷 + 育苗架 / 水槽 / 藤筐与红果），田不在这一格
- 帐篷：`models/parts/tentModel.ts` 的 `TENT_RECIPES` 八档，加一档只加一行；剖面写的是调色板上的档位（`canvas` / `canvasShade` / `canvasDeep` / `trim` / `band` / `rope`），配色在 `parts/tentPalette.ts` —— 默认 `TENT_FABRIC` 是奶白，哪座建筑要自己的色就 `tentFabricOf(...)` 做一套传进 `pushTent`（已分色的：木作坊三座 `lumberCampStyle.LUMBER_TENT` / `timberCampStyle.TIMBER_TENT` / `sawmillStyle.SAWMILL_TENT`，绿一轮比一轮深；采石场 `quarryStyle.QUARRY_TENT` 取石头灰；仓库 `warehouseStyle.WAREHOUSE_TENT` 给得最满，裙边与腰带是橙、缝边是原木色；渔场 `fisheryStyle.FISHERY_TENT` 与熏鱼坊 `smokehouseStyle.SMOKEHOUSE_TENT` 反过来，淡水蓝当帆布主色、暖色只作点缀，熏鱼坊那道的腰带是淡火焰红；市场 `marketStyle.MARKET_TENT` 帆布是金、腰带与圆牌是铁黑；种植园 `plantationStyle.PLANTATION_TENT` 帆布是淡果红、竖向缝边与齿饰是深绿；居住营地 `residenceStyle.RESIDENCE_TENT` 主帐与小帐同色，帆布是淡灰黑；商队行帐 `villager/caravanModel.ts` 的 `CARAVAN_TENT` 帆布是淡紫；中心营地 `campStyle.CAMP_TENT` 帆布留象牙白，靠赤红腰带与黄铜花边做记号，基础营地与两格打通的大营（主帐 + 附属帐）共用这一套）。帆布按建筑分色，点缀色只上裙边、腰带与拼布条）。
- 田地素材：两种作物共用一格苗床（`models/fields/bed.ts`）与叶片画法（`leaf.ts`，莓果用两头收尖的 `pushLeaf`、玉米用直边收梢的 `pushBlade`）。布局 `berryStyle.ts` / `cornStyle.ts`，造型 `berryModel.ts` / `cornModel.ts` 四茬（播种 / 成长 / 结果 / 收获完），登记 `registry.ts`；`crop` 开关在素材页，作物吃 `swayMaterial.ts` 的 `CROP_WIND`；四茬只重建本体与阴影。玉米结果态 0.68 高（莓果丛 0.38、帐篷 0.8~0.9），靠株高与亮黄的玉米棒区分两块田。
- 村民素材：衣着 `villagerRecipe.ts`（种子 → 行头）、词表 / 色板 / 骨架 `villagerStyle.ts`、头像颜色 `villagerSwatch.ts`、造型 `villagerModel.ts`（按骨头分组）、工具 `villagerTool.ts`、推车 `villagerCart.ts`；商队 `caravanModel.ts`（休息 / 走动 / 驻扎：帐篷 + 火堆 + 趴着的驴），驮驴 `donkeyModel.ts` + `donkeyLoad.ts`。
- 建造动画：抖动走游戏秒轴（`sceneSites`，暂停冻住），彩花 / 尘土 / 完工弹跳走现实秒轴（`render/confetti.ts`，暂停也播完）；触发在 `applySites` 的 diff 里，进页面不喷；非法虚影抖动在 `scenePlacement`。
- 建成建筑合批：`render/buildingBatch.ts` 按材质通道（本体 / 影 / 门洞光 / 火苗 / 光池 / 旗）各合成一块；按座数分区域（48 座以内一块、192 座以内 2×2、再多 3×3，`render/batchRegions.ts`），只重建名单变了的区域，整场固定占「区域数 × 通道数」个 draw call；烟与光晕是锚点件（`buildingMount.mountFinishedAnchor`）。院内树按世界坐标、按区域各合成一批（`models/nature/treeModel.ts` 的 `worldTreesOf` + `sceneProps.drawYardTrees`），田按本体 / 影两批（`sceneFields`），三者共用 `render/mergedMesh.ts` 的通道工具。完工弹跳只弹建筑件（树在挂上那一帧就进批）；工地 / 地基要逐座抖，照旧逐座挂。
- 透明 + 双面的材质里，贴地平面与加色混合的一律 `forceSinglePass`（`shadow` / `fireMaterial` / `smokeMaterial` / `cloudShadows` / `scenePlacement` 的范围圈）—— 背面那遍画不出像素、也不改叠色，双遍白白多一次 draw；放置虚影是立体件，背面还参与叠色，保留双遍。
- 素材样张 / 取景：1× 刻度 `hexGridScene.ts` 的 `TILE_WIDTH_PX`，视角范围 `cameraRig.ts` 顶部常量。
- 配色：`app.css` 的 `--page-bg` 与 `hexGridScene.ts` 顶部常量；字体 `app.css` 的 `@font-face`。

## 测试

`test/` 只测纯逻辑（node 环境），按 `src/` 分层：`core/`（含 `core/hex/`）、`models/`、`render/`、`pages/`、`ui/`、`ecs/`、`world/`，一个模块一个文件；`world/` 的集成夹具（推时间 / 挑空地 / 落营地）在 `test/world/harness.ts`，存档夹具（营地 / 大营 / AGE II）在 `test/world/fixtures.ts`。
根目录放跨层守卫：`layers.test.ts` 守 import 方向（models 不引 render、core 不引 models / render / three、world 不引界面、driver 不引 UI 框架、页面不引 three、home 页不引 render、audio 不引界面 / 渲染），`params.test.ts` 与 `golden.test.ts` 守参数表与黄金值，`strings.test.ts` 守调试读数格式、语种缺省与切换。
配乐排曲、提示音映射、建筑选择音、环境音表与两个开关偏好在 `test/audio/`。
改参数或生成规则后重跑 `npm run params`，这几份文件一起提交。端点键要把 `-0` 与 `0` 归一，否则同一条边会算两条。`villagerGeometry.test.ts` 守「没有两块面贴在同一平面」：叠层件错位 ≥ 0.002，贴死会 z-fighting。

## 视觉验收

改取景或配色后截图核对；headless Chrome 带独立 `--user-data-dir`，只清自己启动的实例。改几何后看素材页右上角三角形读数。
