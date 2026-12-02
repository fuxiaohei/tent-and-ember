# 开发说明

## 命令

```bash
npm install        # 依赖（缓存在项目内 .npm-cache/）
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
npm run params     # 重新导出参数表与世界生成的黄金值
```

验收三条：`typecheck` / `test` / `build`。开发时首页是 `/`，素材页是 `/assets.html`。

## 目录

```
src/
├── main.tsx                    入口：渲染启动页外壳（StartView）
├── styles/app.css              底色、字体、画布与工具栏
├── ecs/                        通用 ECS 核心库（零游戏耦合）
├── strings/                    界面文案（en.ts 一处写全）
├── ui/                         图标 / 资源图标 / 自绘下拉 / 季节选项 / SaveSlotRow（存档槽行）
├── pages/start/                启动页：StartView（外壳 + loading）/ StartLogo / NewGamePanel / LoadGamePanel / MiniMap / startState
├── pages/home/                 首页：HomeView / HomeToolbar / TimeBar / ResourceBar / PopulationBar /
│                               DebugBar / BuildDock（含 BuildMarks 小画）/ BuildProgress / TileInfoCard / VillagerAvatar / WeatherSelect / LoadModal
├── pages/assets/               素材页：AssetsView / assetQuery / 样式与入口
└── game/
    ├── core/hex/               coords / grid / mapShape / tiles / coverage / reach / roads / harvest /
    │                           tileSelection / props / trees / rocks / fish / specimens /
    │                           terrain（地形词汇）/ terrainColors（基础色）/ terrainBuild（总装）/
    │                           terrainForest / terrainStone / terrainLake
    ├── core/                   balance / random / math / gameTime / dayPhase / construction / season / seed / mapName /
    │                           resources / consumption / experience / trend / villagers / villagerAction / weather / farm / sawmill / save（存档格式）
    ├── world/                  schema / systems / gameWorld
    ├── models/                 几何与摆位（只产数据，不碰材质 / 场景）
    │   ├── 词汇与层高          types（TreeItem / FlagGeometry / BuildingParts / FinishedBuilding）与 layers
    │   ├── kit/                公共零件：light 假光照 / palette / primitives / shadow / fence / geometry
    │   ├── parts/              组件件：tentModel（装配 + 风摆）/ tentRecipe / tentCanvas /
    │   │                       tentFrame / tentDecor / tentGlow（帐篷六件套）/
    │   │                       totemModel / flagModel / sawmillModel / lumberWood / fire /
    │   │                       fishModel（一条鱼）/ smokeModel（烟团）
    │   ├── buildings/          建筑：registry（BUILDINGS 登记表）/ foundationModel+Style /
    │   │                       campStyle / campModel / campSiteModel / grandCampStyle /
    │   │                       grandCampModel / grandCampSiteModel / lumberCampStyle /
    │   │                       lumberCampModel / lumberCampSiteModel / warehouseStyle /
    │   │                       warehouseModel / warehouseSiteModel / marketStyle /
    │   │                       marketModel / marketSiteModel / sawmillStyle / sawmillModel /
    │   │                       sawmillSiteModel / quarryStyle / quarryModel / quarrySiteModel /
    │   │                       fisheryStyle / fisheryModel / fisheryFoundationModel /
    │   │                       fisherySiteModel / smokehouseStyle / smokehouseModel /
    │   │                       smokehouseSiteModel / plantationStyle / plantationModel /
    │   │                       plantationSiteModel / residenceStyle / residenceModel /
    │   │                       residenceSiteModel
    │   ├── fields/             田地：registry / berryStyle / berryModel（四茬）
    │   ├── villager/           村民：villagerRecipe（种子抽衣着）/ villagerStyle（词表 / 色板 / 骨架）/
    │   │                       villagerSwatch（头像用的颜色与体型）/ villagerModel（按骨头分组的几何）/
    │   │                       villagerTool（手上的家伙）/ villagerCart（送货的推车）
    │   └── nature/             场景物：treeModel / rockModel / roadModel
    ├── render/                 材质、场景与表现参数
        ├── 场景与相机          hexGridScene（编排）/ assetScene / cameraRig
        ├── 场景分层            sceneGround（地面与湖面）/ sceneProps（树与石头）/ sceneSites（工地）/
        │                       sceneFields（莓果田）/ sceneVillagers（居民的闲逛与干活）/
        │                       scenePlacement（放置虚影与范围）/ sceneWeather（云影与降水）
        ├── 材质与挂载          treeMaterial / lakeMaterial / swayMaterial / flagMaterial / shadow / buildingMount /
        │                       villagerMount（关节树 + 待机动作）
        ├── 覆盖范围             coverageOutline（范围边缘的虚线几何）
        └── 表现参数            terrainPalette / treeSeasons / dayTint / cloudLayout / cloudShadows /
                                precipitation / mapMask / lakeShimmer
    └── driver.ts               驱动层：世界 + 场景 + 循环 + 命令 / 事件（UI 唯一接口）
        saveStore.ts            存档槽：localStorage 两个槽（手动 / 自动）的读写
        saveFile.ts             存档文件：JSON 导出下载与本地载入

assets.html                     素材页入口
public/                         favicon、字体（Baloo 2，OFL）与启动页背景图
test/                           按 src 分层（core/ hex/ models/ render/ pages/），ecs/ 与 world/ 各一层，只测纯逻辑
scripts/                        collect（参数与黄金值的收集）/ export（npm run params 的入口）
docs/params.json | params.md    自动生成的参数表；黄金值在 test/fixtures/golden.json
```

## 约定

- 游戏状态都在 `ecs/` 的 `World`：驱动层填意图、每帧 `tick()`、从 `view()` 读快照；UI 不直接碰世界，`game/driver.ts` 是唯一接口，新玩法先加这里。页面用到的渲染类型（`CameraMode` / `SceneStats` / `WorldView`）也由 `driver` 转出，首页不 import `render/`；场景工厂 `createScene` 可注入。
- `core/` 只写纯函数，不依赖 three / DOM；three 只在 `render/`，统一从 `three/webgpu` 导入。
- 数值只住 `core/balance.ts`：时间流速与日历、每座建筑的建造时长与服务半径、地块规模与种子、每格树石数量、林地与石滩湖的构成比例。算法阈值（半径 / 噪声 / 盐值 / 评分）、表现时长、配色与几何留在各自模块；单位写进名字（`*GameSeconds` / `*Seconds`），派生值就地算。调参常量写在模块顶部并 `export` —— `npm run params` 靠模块导出生成参数表，私有常量不会进表。
- 分布数据（地形 / 树 / 石头）在 `core/hex/`，模型在 `game/models/`、颜色与材质在 `render/`；地图与素材页共用同一份数据。建筑造型原则见 `game/models/README.md`。
- 界面文案只住 `src/strings/en.ts`，组件不写字面量。
- 季节与天气是表现层，不进世界状态；世界只存游戏时间。
- 页面底色 `#EAEAEA` 只在 `app.css` 定义，画布透明清屏。
- 相机固定 35° 俯角、45° 方位角；1× 一格对边 70px，缩放 0.5×–3×。
- 桌面优先，`body { min-width: 800px }`。
- 素材页（`assets.html`）收地面样张、建筑、田地与村民；可见状态全写在 query（`asset` / `season` / `time` / `stage` / `crop` / `smoke`），读写在 `pages/assets/assetQuery.ts`。
- `ecs/` 的实体 / 查询 / 命令 / 事件等能力目前只用了资源 / 服务，其余等建筑 / 居民接入世界时再启用。

## 常见改动

- 网格 / 地图：尺寸与种子在 `core/balance.ts`（`GRID_COLS` / `GRID_ROWS` / `DEFAULT_MAP_SEED`），`core/hex/grid.ts` 的 `GRID_FRAME`、`mapShape.ts` 的形状调参区与 `AREA_FRACTION`；`?seed=` 解析在 `core/seed.ts`。地图名字按种子抽取在 `core/mapName.ts`（词表固定 50 个，换名字就是词表改一行）。
- 地形分布：石滩 / 湖的总格数、白地占比、每片林的大小在 `core/balance.ts`，半径与噪声等在 `core/hex/terrain.ts` 顶部调参区；地形颜色 `render/terrainPalette.ts`。
- 时间 / 日历 / 昼夜：流速与日历数值在 `core/balance.ts`（1s = 10min、5 天一季、08:00 开局），换算在 `core/gameTime.ts`，时段在 `core/dayPhase.ts`，光色 `render/dayTint.ts`。
- 资源：七项默认值在 `core/balance.ts`（`DEFAULT_RESOURCES`），种类 / 趋势 / 数值格式与 `?resource=` 覆盖在 `core/resources.ts`（`BASIC_RESOURCE_KINDS` AGE I 四项 + `AGE2_RESOURCE_KINDS` 木板 / 熏鱼 / 金币，木板由锯木厂加工产出、熏鱼与金币数值恒 0 待对接），栏在 `pages/home/ResourceBar.tsx`（两行，第二行与格子明细的 AGE II 三种只在 `experience.age >= 2` 出现，明细的种类列表随 `driver` 的 storage 视图走）；数字读世界快照里所有仓储的合计（生产场里 / 在途车 / 成熟田都不算，车送到仓储才涨），趋势按 1 游戏小时前 → 现在的差值，比较 `core/trend.ts` 的持有量：仓储 + 生产建筑场内 + 锯木厂原料与产品 + 未卸货车 + 成熟田未采（生产一开始箭头就动）；数值文本在 1K 以下只显示整数（向下取整），1K 以上按千进档，`1200` 显示 `1.20K`。
- 人口：默认值在 `core/balance.ts`（`DEFAULT_POPULATION`，人口 / 已上工 / 岗位三个整数），栏在 `pages/home/PopulationBar.tsx`。
- 人口消耗：`core/balance.ts` 的 `VILLAGER_MEAL_GAME_SECONDS` 是平时每人 1 点的间隔（12 游戏小时），`VILLAGER_WINTER_MEAL_GAME_SECONDS` 是冬天吃 1 点的间隔（8 游戏小时，柴火按 `VILLAGER_FUEL_GAME_SECONDS` 8 小时），`VILLAGER_MEAL_SETTLE_GAME_SECONDS` 是结算间隔（1 游戏小时，平时按 1/12 份/人、冬天按 1/8 份/人扣）；食物 / 鱼的选择与每次计数在 `core/consumption.ts`（按仓储余量加权，随机序列由地图种子 + 结算时刻派生）；建筑日常维护 `upkeepCostOf`（每座每天 1 点木柴、石头每两座向上取整 1 点，只数建成的、含营地）在同一节拍摊 1/24 扣，哪种是 0 就跳过、扣到 0 为止；世界资源 `Consumption` 记上一次结算的整点与结果，`Game/ConsumeResources` 排在 `Game/DeliverResources` 之后，按小时逐次从营地 / 仓库扣，冬天额外扣木材；`WorldView.meal` 给营地气泡用。
- 经验：规则在 `core/experience.ts`（`ExperienceState` / `settleExperienceHour` / `addExperience` / `experienceViewOf`），常量在 `core/balance.ts` 的「经验」节；世界资源 `Experience`，随 `Game/ConsumeResources` 的小时节拍结算（断粮 = 这小时口粮没吃足、维护欠费 = 木柴与石头都扣不到），每日凌晨 4 点发 `EXPERIENCE_DAILY_GAIN`、出过事的那天不发（`settledAt` 记已发过的结算点，同一结算点只发一次），`Game/PlaceBuilding` 放下营地加 `EXPERIENCE_CAMP_GAIN`；当前上限 `experienceCapOf()` 现在恒等于总最大值，将来科技解锁从它改小，规则与 UI 都按「当前上限」封顶 / 压暗；`WorldView.experience` 给人口栏最左的经验条（`PopulationBar`）；旧档没有 `experience` 字段按初始态读（0），`SAVE_VERSION` 不变。
- 生产建筑暂停：`BuildSite.paused` 随存档（旧档缺字段按未暂停读），地块卡的 Pause / Resume 走 `HostInput.sitePause` → `Game/SetSitePause`（排在 `Game/AssignJobs` 前，只翻开关）；`Game/AssignJobs` 先把暂停场里、已经没有在途车的人退回闲人，再跳过暂停场补人，给补到人的场把 `SiteHarvest.lastAt` 推到当下；`Game/GatherResources` 跳过暂停 / 没工人的场，`Game/DeliverResources` 暂停 / 没工人的场不再发新车（在途照常送完），`advanceFarm` 的 `paused` / `staffed` 控制不采不补种；画面在 `render/sceneVillagers.ts` 的 `backHome` 模式沿路走回住址。
- 生产建筑采集：范围、选格、速率与采完换格在 `core/hex/harvest.ts`（按建筑查 `GATHER_SPECS`，工作时段 1 小时 1 点、空闲 2 小时 1 点，时段取 `BuildSpec.workHours`；场地容量 `GATHER_CAPACITY = 100`；`claimed` 传这一帧别座场子占着的格子，一格只归一座场子采），世界资源 `Harvests` 每座建成的生产建筑一条，系统 `Game/GatherResources` 在 `assignJobs` 之后跑，一份都没变就不写资源；采到的资源先在场里，进资源栏靠推车上交。地块卡的 `Inventory` / `Gathering`、`+4` 与满仓图标（`HomeView` 的 `fullMarkers`，每座满仓场一枚、种植园与采集场均算；卡片里 `x/y` 满了也在数值前带同一枚）在 `driver.ts` / `HomeView.tsx` / `TileInfoCard.tsx`，树消失走 `render/sceneProps.ts` 的 `setTrees`。
- 锯木厂加工：`core/sawmill.ts` 的 `stepTimber`（工作时段 3 游戏小时 1 块木板、其余 6 小时，每块吃 2 木；产品 `GATHER_CAPACITY` 封顶，原料 `SAWMILL_RAW_CAPACITY = 20` 独立记账；停产不补时，料断 / 满仓时半块板进度不留）与 `pickWoodSource`（原料 < `SAWMILL_FETCH_AT` 就找「余额 > `SAWMILL_FETCH_AMOUNT`」的最近仓储搬一车，搬进来那一刻从资源栏扣）；世界资源 `Sawmills` 每座建成的锯木厂一条（原料 / 产品 / `progress` / `sendAt` / `lastAt`，旧档缺字段按空表读、有工地重建一条），系统 `Game/ProcessTimber` 排在采集之后、送货之前，暂停 / 没工人停产不补料；产品走 `Game/DeliverResources` 的第三族发车（kind `plank`，门槛抖动 / 到货 / 塞不下退回与另两族同款）。地块卡原料 / 产品两行（`TileInfoCard` 的 `inventory.raw`）。
- 居民：营地与居住营地各住 `VILLAGERS_PER_HOME` 个（`BuildSpec.housing`），建成时由 `Game/GrowPopulation` 按「地图种子 + 住址格」长出，id 顺延、名字全局不重（生成在 `core/villagers.ts`）；空位是每座住址周围走得过、没盖东西的邻格（`homeSpots`，按 `HomeSpots[]` 分组，人名单 / 建筑 / 格子表任一变了重算）。住户闲逛的作息 08:00~18:00（`villagersOutAt`，快照里的 `villagersOut`），已分工的工人出没按各自建筑的工作时段（`SiteView.workNow`）；出门 / 回家的落点在自己家门口：目标落进背面开口就从背面出来，其余走正门（`homeDoor(home, building)` 给门朝向），直线不穿帐篷。`Game/AssignJobs` 给有岗位的工地补闲人（`idleVillagers` 按 id 取），每人从自己的住址按路网算 `arriveAt`（上班赶路 2×，`VILLAGER_WORK_WALK_MULTIPLIER`）；满员才写 `startedAt`，先到的人先藏进工地等（快照里的 `working`）。施工班不受作息约束，建成进屋后不再出来。上班路线从脚下那一格沿自家外圈（`homeRingWalk`）绕到路网的第一格，不穿住址那一格。走位与姿态在 `render/sceneVillagers.ts`，不写世界。
- 天气 / 云影 / 降水：`core/weather.ts`、`render/cloudLayout.ts` + `cloudShadows.ts`、`render/precipitation.ts`。
- 湖面：`render/lakeShimmer.ts` 的参数、`lakeMaterial.ts` 的材质。
- 建造：时长、服务半径、岗位、仓储容量与建造费用在 `core/balance.ts` 的 `BUILD_SPECS` 一张表（按建筑登记），规则、阶段与范围查询在 `core/construction.ts`（`SITE_STAGES` / `buildBlock` / `placeBlock` / `buildCostOf` / `coverageRadiusOf` / `jobSlotsOf` / `storageCapacityOf`，`BuildSite.startedAt` 为 `null` = 还在等人），范围内有哪些格在 `core/hex/coverage.ts`，从营地走不走得到在 `core/hex/reach.ts`（水面 / 树林 / 石滩都过不去，读的是当前格子表：采集完用 `tiles.withoutElement(coord)` 换一张表，路与可建范围跟着变），三态几何登记表 `models/buildings/registry.ts`，世界入口 `input.place`（`PlaceRequest`）；`placeBlock` 先判地形 / 占用 / 相邻（建筑之间要隔一格，六邻有建筑的格子不落、田不算，`adjacent`） / 可达，再用 `canAfford` 看营地和仓库的合计够不够 `buildCostOf`，不够返回 `resources`（界面弹 `Not enough resources`），`Game/PlaceBuilding` 通过后用 `spendResources` 从营地和仓库扣费。建筑落地时顺带铺路：从新建筑沿空地接到最近的一格已有土路或建筑（一样近时先接建筑），`core/hex/roads.ts`（`shortestWalk` 在 `core/hex/reach.ts` 里共用）；工人上班走 `roadPath`（路网 BFS），每格 `VILLAGER_TILE_GAME_SECONDS` 换算到岗时间；路段（`RoadLink`）记进 `Roads` 资源，泥痕几何在 `models/nature/roadModel.ts`（只画记下来的段，泥痕在院子边上停住、从建筑后面过去）。渔场是唯一落水上的：`buildBlock` 里单独判湖面与六邻里的岸，可达性看岸格；接路仍从渔场这一格出发，第一段跨上岸，泥痕按院子边裁在岸格这一侧、不下水。加一座能落的建筑：`PLACEABLE_BUILDINGS` 加 id、`balance.ts` 的 `BUILD_SPECS` 加一行、`BuildMarks.tsx` 的 `BUILDING_MARKS` 加一张小画；要挨着某种地形就再加一条 `elementAround` 判断与一个 `BuildBlock` 原因；要收建造费就在同一个 `BuildSpec` 里写 `cost`。
- 营地升级（grand camp）：条件在 `core/construction.ts` 的 `campUpgradeBlock`（营地已建成、经验到 `experienceCapOf(1)`、`CAMP_UPGRADE_COST` 付得起、六邻里有一个空位做附属格），附属格候选 `campAnnexCandidates`（非水面 / 无树石 / 无工地 / 无田，免「建筑隔一格」）；`HostInput.upgradeCamp` → `Game/UpgradeCamp` 重判一次后随机挑附属格、扣款、`upgradeExperience`（归零换 age）、加 `CAMP_UPGRADE_POP` 个闲人、主格换 `grand-camp` 并记 `BuildSite.annex`；两格都被 `siteCovers` 算占用（落位 / 种田 / 住户空位），`isCampBuilding` 是营地类分流的唯一入口，`annexYawAt` 给渲染与住址门口同一方位；经验上限按 `experienceCapOf(age)`（AGE I 100、AGE II `EXPERIENCE_AGE2_MAX`），旧档 `age` 缺省 1。
- 工作时段：每座建筑在 `BuildSpec.workHours` 里配（游戏小时，左闭右开，`start > end` 跨零点、`start === end` = 不工作；没写走 `DEFAULT_WORK_HOURS`，即全村作息 8~18），`workHoursOf(building)` 是唯一读取点；采集速率分档、种植园采摘、发车窗口、工人出没都读它，时间换算在 `core/gameTime.ts` 的 `isWorkHour` / `workSecondsBetween`。住户闲逛仍按 `VILLAGER_DAY_START_HOUR` / `VILLAGER_DAY_END_HOUR`，施工班不受作息约束。
- 树 / 石头：每格几棵 / 几块在 `core/balance.ts`；每棵 / 每块的资源量也在那里（`WOOD_PER_TREE` / `STONE_PER_ROCK`），单体挂在 `TreePlacement.wood` / `RockPlacement.stone`，格子合计 `tileResourcesOf` 在 `core/hex/props.ts`、信息卡显示；砍掉一格用 `withoutTrees(props, coord)` 换一份树表、`tiles.withoutElement(coord)` 去掉元素，场景在 `setProps` 里重画整片林子。造型 `models/nature/treeModel.ts`（variant 0/1 松树、2 圆冠备用）/ `models/nature/rockModel.ts`；幼树与场边树走 `buildTreeBatch`，会风摆、换季变色。
- 鱼：上限与恢复在 `core/hex/fish.ts`（cap 按 seed + 坐标定值，lake 100–200 / deeplake 翻两倍），`FISH_PER_TILE` / `FISH_RECOVER_GAME_SECONDS` 在 `core/balance.ts`；恢复走 `Game/FishRecovery` 系统（每 2 游戏小时 +1 到 cap，变了才写），信息卡显示 `当前/上限`。
- 建造动画：建造中抖动走游戏秒轴（`sceneSites`，暂停冻住），彩花 / 尘土 / 完工弹跳走现实秒轴（粒子池 `render/confetti.ts`，暂停也播完）；触发都在 `applySites` 的 diff 里（动工 / 建成），进页面不喷；非法虚影抖动在 `scenePlacement`。
- 营地素材：布局 `models/buildings/campStyle.ts`，造型 `models/buildings/campModel.ts` / `models/parts/totemModel.ts`，火光 `render/buildingMount.ts`。
- 伐木场素材：布局 `models/buildings/lumberCampStyle.ts`，造型 `models/buildings/lumberCampModel.ts` / `models/parts/lumberWood.ts` / `models/parts/sawmillModel.ts`；帐篷用 `tentModel` 的 `work1` 工作档。
- 木材厂素材：布局 `models/buildings/sawmillStyle.ts`，造型 `models/buildings/sawmillModel.ts` / `sawmillSiteModel.ts`（精致帐篷 + 锯木台（圆锯片）/ 木牌 / 原木堆 / 板堆），树比别家多（圆冠与松混着）。
- 仓库素材：布局 `models/buildings/warehouseStyle.ts`，造型 `models/buildings/warehouseModel.ts`（大号干活帐篷 + 货箱 / 木桶 / 麻袋）。仓库要 1 个岗位、自己存 1000 点；工人建成后白天站在仓库边待机（`sceneVillagers` 的 `staff`），入夜进屋，收货不等他到岗。
- 市场素材：布局 `models/buildings/marketStyle.ts`，造型 `models/buildings/marketModel.ts` / `marketSiteModel.ts`（精致帐篷 + 一座小货摊 / 招牌小旗 / 火堆 / 果箱与藤筐）。
- 采石场素材：布局 `models/buildings/quarryStyle.ts`，造型 `models/buildings/quarryModel.ts`（帐篷 + 石料垛 / 待劈岩块 / 碎石）。
- 渔场素材：布局 `models/buildings/fisheryStyle.ts`，造型 `models/buildings/fisheryModel.ts`（湖上六边形木台 + 帐篷 / 渔网架 / 晒鱼架 / 鱼箱）；地基是木桩撑起的空木台（`fisheryFoundationModel.ts`），建造中在台面上立骨架（`fisherySiteModel.ts`）。
- 熏鱼坊素材：布局 `models/buildings/smokehouseStyle.ts`，造型 `models/buildings/smokehouseModel.ts` / `smokehouseSiteModel.ts`（精致帐篷 + 熏炉 / 熏鱼架 / 烧鱼堆 / 鱼箱与陶罐）；烧鱼堆上一串烟（`models/parts/smokeModel.ts` 的烟团，鱼是 `parts/fishModel.ts` 的），停 / 放与升腾在 `render/buildingMount.ts` 的 `stepSmoke` —— 游戏里跟工地的 `paused` 走，素材页有播 / 停开关（地址栏 `smoke=play|stop`）。
- 居住营地素材：布局 `models/buildings/residenceStyle.ts`，造型 `models/buildings/residenceModel.ts`（主帐 + 小帐 + 晾衣绳 / 火塘 / 水桶 / 长凳）。
- 种植园素材：布局 `models/buildings/plantationStyle.ts`，造型 `models/buildings/plantationModel.ts` / `plantationSiteModel.ts`（苗圃帐篷 + 育苗架 / 水槽 / 藤筐与红果）；田不在这一格里；种植园已能落，田按 `core/farm.ts` 的六格轮种生长。
- 田地素材：布局 `models/fields/berryStyle.ts`，造型 `models/fields/berryModel.ts` 的四茬（播种 / 成长 / 结果 / 收获完），登记表 `models/fields/registry.ts`；素材页的「Fields」分组与 `crop` 开关（地址栏 `crop=`），作物吃的是自己的风 `render/swayMaterial.ts` 的 `CROP_WIND`。苗床与植株同属一格几何，四茬只重建本体与阴影。
- 帐篷：`models/parts/tentModel.ts` 的 `TENT_RECIPES` 八档，加一档只加一行数据。
- 村民素材：衣着配方 `models/villager/villagerRecipe.ts`（种子 → 一套行头）、词表 / 色板 / 骨架 `villagerStyle.ts`、头像颜色 `villagerSwatch.ts`、造型 `villagerModel.ts`（部件按骨头分组）、手上的家伙 `villagerTool.ts`、推车 `villagerCart.ts`（挂在村民脚下）；
- 渔场：`GATHER_SPECS.fishery` 的 `order` 是 `fullest`（挑鱼最多的水格，含自己那一格），
  `isTarget` 看 `fish` 的存量，采完只是把那一格鱼写 0（`emptiedFish`，恢复从这一刻起算），
  湖本身不删；渔场落在水格上，人走不过去 —— `accessTileOf` 给出旁边的落脚格，
  铺路、送货运距、施工站位、推车起点都按它算。冬天 `GatherWorld.frozen` 为 true 时
  `isTarget` 不给目标、库存不涨；`gatherPointsBetween` 按换季边界跳过冬天，
  春天自动重新挑目标。鱼群恢复不受影响。
- 生产建筑采集：`core/hex/harvest.ts` 按建筑查 `GATHER_SPECS`（资源种类、白夜速率、目标元素、每格产量、采完怎么抹掉），`Game/GatherResources` 对伐木场 / 采石场各跑一遍；采石场用 `tileStoneOf` / `withoutRocks`，砍树 vs 挥镐的动作与家伙在 `sceneVillagers` 里按建筑给；石头要能消失，`sceneProps.setRocks` 与 `setTrees` 同一套重建方式。
- 种植园：`core/farm.ts` 管六格轮种（`FarmField` / `PlantationFarm`，18h 成熟、30~60 产量、工作时段 4/h，时段取 `BuildSpec.workHours`），世界资源 `Plantations` 每座一条，`Game/GrowPlantations` 在 `assignJobs` 之后跑；食物先进 `stored`（`GATHER_CAPACITY`），`Game/DeliverResources` 把种植园也接进同一套 `Carts`（`kind = 'food'`），第二个工人推车。冬天 `advanceFarm` 把成熟 / 在采的田冻成 harvested、未熟的停止生长，场里存货照常发车（发车不看季节）；田格进 `WorldView.fieldSlots`，`placeBlock` 用 `field` / `no-fields` 拦建造。田的几何在 `render/sceneFields.ts`，四茬来自 `models/fields/registry.ts`；地块卡与 `TileSelection.field` 读 `FarmFieldView`，作物类型 `PLANTATION_CROP`（`CropId`）在 `core/farm.ts`，种植园与田的卡片都显示它（`strings.tile.cropType`）。
- 生产建筑上交：仓储 `Game/Storage`（`StoreState`：营地一份 + 每座仓库一份 + 合计的 1 小时前那份 + 采样时刻，容量在 `BUILD_SPECS.storage`，`core/resources.ts` 的 `storeResource` 夹容量）、在途车 `Game/Carts`（`core/hex/delivery.ts` 的 `CartTrip`：出发 / 到仓储 / 回场三个游戏秒时刻与 `dest`），`Game/RegisterWarehouses` 给刚落下的仓库补一条空库存，`Game/DeliverResources` 排在 `Game/ConsumeResources` 之前（到货先入库、再吃饭），用 `pickStoreForCart` 在营地与仓库里挑最近的、还装得下一车的一座（只在出发那座场自己的工作时段里发车，看 `BuildSpec.workHours`）；发车门槛在 `CART_LOAD..CART_LOAD+2` 里随机挑（`cartDepartThreshold`：地图种子 + 发车时刻 + 场坐标派生，发完一车重抽；状态里的 `sendAt`，旧档没有按 `CART_LOAD` 读），一车仍装 `CART_LOAD`，存量攒过头就直接发；空位把在途车的货预留掉（`storeOptionsWithInFlight`，发车那一刻扣、到货转实账），两族候选混排按 `cartQueueOrder`（地图种子 + 时刻派生）随机序先到先得，空位只够一车时随机一座先发、其余攒在场里；仓储塞不下的部分退回出发的场里（不封顶，可短暂超过 `GATHER_CAPACITY`）；场景按 `SiteView.cart.dest` 的进度沿折线摆推车的人（`buildVillagerCart`）。
- 伐木场砍树动画：建成的场子白天只在场的采集格（`SiteView.harvest.target`）边留一个工人（`core/villagers.ts` 的 `harvestVillager` 派人、`harvestSpot` 对着最靠镜头的那棵树站），状态机是 `render/sceneVillagers.ts` 的 `toChop` / `chop`；只做动画，采集速率与库存全在 `core/hex/harvest.ts`。
挂载与动作姿态 `render/villagerMount.ts`（待机 / 走路 / 推车 / 伐木 / 采石 / 钓鱼 / 摘果 / 建造八个动作，工具挂右手小臂）；素材页样张在 `core/hex/specimens.ts` 的 `buildVillagerSpecimens`，一个动作一张，推车那张只站一个人。
- 季节换色：`render/treeSeasons.ts` 与 `terrainPalette.ts` 的 `SEASON_GROUND_SHIFT`；换季时长 `core/season.ts` 的 `SEASON_FADE_SECONDS`。
- 素材样张：`core/hex/specimens.ts`；1× 刻度 `hexGridScene.ts` 的 `TILE_WIDTH_PX`；视角范围 `cameraRig.ts` 顶部常量。
- 配色：`app.css` 的 `--page-bg` 与 `hexGridScene.ts` 顶部常量；字体 `app.css` 的 `@font-face`。

## 测试

`test/` 只测纯逻辑（node 环境），按 `src/` 分层：`core/` 与 `core/hex/`、`models/`、`render/`、`pages/`，`ecs/` 与 `world/` 各一层，一个模块一个文件；`world/` 的集成夹具（推时间 / 挑空地 / 落营地）在 `test/world/harness.ts`。`layers.test.ts` 守目录之间的 import 方向（models 不引 render、core 不引 models / render / three、world 不引界面、driver 不引 UI 框架、页面不引 three、home 页不引 render）。`params.test.ts` 与 `golden.test.ts` 守导出的参数表与黄金值没有过期：改参数、改生成规则后重跑 `npm run params`，这几份文件要一起提交。端点键要把 `-0` 与 `0` 归一，否则同一条边会被算成两条。`villagerGeometry.test.ts` 守「没有两块面贴在同一平面」：叠层件的面错位要留 ≥ 0.002，贴死会 z-fighting。

## 视觉验收

改取景或配色后截图核对；headless Chrome 带独立 `--user-data-dir`，只清自己启动的实例。改几何后看素材页右上角三角形读数。
