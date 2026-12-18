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
npm run shots      # 素材页逐座建筑截四视角图到 public/images/buildings/
```

验收三条：`typecheck` / `test` / `build`。开发时首页是 `/`，素材页是 `/assets.html`，压测页是 `/bench.html`，地图展示页是 `/map.html`，资源卡展示页是 `/rescard.html`。
CI（`.github/workflows/ci.yml`）在 push（`main` / `dev`）与 PR 上依次跑 `lint` / `typecheck` / `test` / `build`。

## 目录

```
src/
├── main.tsx                 入口：渲染启动页外壳
├── styles/app.css           底色、字体、画布与工具栏
├── ecs/                     资源 / 服务 / 系统 / 调度（零游戏耦合）
├── strings/                 中英文字典、读数格式、语种存取
├── ui/                      图标、资源 / 建筑图标、下拉与存档槽行
├── pages/                   start（启动）/ home（首页）/ assets（素材）/ bench（压测）/ map（地图展示）/ rescard（资源卡展示）
└── game/
    ├── core/                规则与数值：balance / 时间 / 季节天气 / 资源 / 建造 /
    │                        村民 / 经济 / 存档；core/hex/ 是六边形地图
    ├── world/               schema（资源登记）/ systems/（按数组顺序跑的系统）/
    │                        view（快照类型）/ readModel（快照投影）/ restore（存档恢复）/
    │                        gameWorld（组装 / 存档）
    ├── models/              几何与摆位（只产数据）：kit / parts / buildings / fields /
    │                        villager / nature / terrain
    ├── render/              材质、场景与表现参数：场景入口、分层、挂载、材质、天气
    ├── audio/               配乐、音效、环境音与开关
    └── driver.ts            驱动层：世界 + 场景 + 循环 + 命令 / 事件（UI 唯一接口）
        driver/              类型面与选择读模型
        saveStore.ts         localStorage 两个存档槽
        saveFile.ts          存档 JSON 导出 / 载入

assets.html                  素材页入口
bench.html                   压测页入口
map.html                     地图展示页入口（2×2 预览，不进游戏世界）
rescard.html                 资源卡展示页入口（AGE I/II 与 AGE III 对照，不进游戏世界）
public/                      favicon、字体、启动页背景、建镇纪念图与建筑素材图
scripts/                     params 收集与导出、素材页截图（见 scripts/README.md）
test/                        按 src 分层；跨层守卫在根目录
docs/params.json | params.md 自动生成的参数表；黄金值在 test/fixtures/golden.json
tech-preview/                技术预览页（不参与构建 / 测试）
```

## 约定

- **依赖方向**：`core` 不依赖 three / DOM / models / render；`models` 只依赖 core；`render` 依赖 models；`world` 依赖 core 与 ecs；`driver` 依赖 world / render；`pages` 只通过 driver 拿世界与场景类型。`test/layers.test.ts` 守这条线。
- **状态流**：游戏状态都在 `ecs/` 的 `Runtime` 资源里。UI 往 `HostInput` 填意图，世界每帧 `tick()`，UI 从 `view()` 读快照；页面不直接碰世界。
- **ECS 只到这四样**：资源 / 服务 / 系统 / 调度。系统在 spec 里声明读写的资源与服务，`systems/index.ts` 的数组就是执行顺序；没有实体、查询、命令与事件。
- **数值只住 `core/balance.ts`**：时间、建造、资源、经济、人口等调参值集中在这里；算法阈值、表现时长、配色与几何留在各自模块。单位写进名字（`*GameSeconds` / `*Seconds`），派生值就地算。
- **调参常量要 `export`**：`npm run params` 靠模块导出生成参数表，私有常量不会进表。参数表按 `src/game/<模块>.ts` 单文件读取，`balance.ts` / `construction.ts` 不要改成目录。
- **界面文案只住 `strings/`**：`en.ts` 定类型，`zh-CN.ts` 逐键对应；组件只 `import { strings }`，不写字面量。模块顶层不要读文案，要在 JSX 里读。
- **表现层不进世界**：季节、天气、昼夜、配乐都是表现层；世界只存游戏时间。声音只在 `audio/` 里碰 Web Audio。
- **页面底色**：`#EAEAEA` 只在 `app.css` 定义，画布透明清屏；桌面优先，`body { min-width: 800px }`。
- **品牌色**：`app.css` `:root` 的 `--brand-*` 九个 token（帆布 / 纸面 / 草地 / 松针 / 木杆 / 篝火 / 旗红 / 墨色 / 篷彩黄），只管启动页 / 品牌物料；地图渲染色在 `models/kit/palette.ts`，两套不混用。
- **透明材质**：贴地平面与加色混合的材质保持 `forceSinglePass`；双遍不会多出像素，只会多一次 draw。
- **调试栏**：季节 / 天气调试栏挂在 `import.meta.env.DEV` 下；FPS / 三角形 / 渲染调用每秒采样，设置里的「显示 FPS」开关控制顶部 card 显隐。

## 改哪里

| 想改 | 先看 |
|---|---|
| 地图形状、地形、树石鱼 | `core/balance.ts`、`core/hex/`、`render/terrainPalette.ts` |
| 扩展地图、补丁、新土地矿点 | `core/hex/{mapShape,parcels,deposits}.ts`、`world/systems/expansion.ts`、`pages/map/`、`render/sceneProps.ts` |
| 时间、季节、天气、昼夜 | `core/gameTime.ts`、`core/season.ts`、`core/weather.ts`、`core/dayPhase.ts`、`core/snowCover.ts`、`world/systems/snowCover.ts`、`render/dayTint.ts` |
| 资源、仓储、趋势 | `core/{resources,trend}.ts`、`world/systems/{logistics,consumption}.ts`、`pages/home/ResourceCard.tsx` |
| 住址工具架、仓库送货小车 | `core/supplies.ts`、`world/systems/supplies.ts`、`render/villagerJobs.ts` |
| 建造、道路、升级 | `core/construction.ts`、`core/hex/{coverage,reach,roads}.ts`、`world/systems/build/`、`models/buildings/`；base camp 建造过程接施工动画（`render/sceneSites.ts` + `models/buildings/campBuildModel.ts`）；base camp 落位要够起手三条活路（走得到的水岸 / 林缘 / 石缘） |
| 采集、种植园、锯木厂、熏鱼坊、砖窑、工坊 | `core/hex/harvest.ts`、`core/farm.ts`、`core/sawmill.ts`、`core/smokehouse.ts`、`core/brickKiln.ts`、`core/workshop.ts`、`world/systems/production/` |
| 居民、心情、离乡、迁入 | `core/villagers.ts`、`core/mood.ts`、`core/efficiency.ts`、`world/systems/{population,migration,mood}.ts`、`render/villager*.ts` |
| 贸易、节庆、请愿、年景 | `core/{trade,festival,tax,petition,omen}.ts`、`world/systems/{trade,festival,tech}.ts`、`pages/home/{TradeDock,TownDock}.tsx` |
| 经验、里程碑、建城收尾 | `core/{experience,milestones,cityGoals}.ts`、`world/systems/{consumption,milestones,cityGoals,tech}.ts`、`pages/home/{PopulationCard,GoalBar,ChroniclePanel,CityReportPanel}.tsx` |
| 界面、文案、图标 | `pages/home/`、`strings/`、`ui/` |
| 建筑 / 村民 / 田地素材 | `models/` 与素材页；建筑造型原则见 `game/models/README.md` |
| 施工动画素材（素材页建筑样张的动画档：营地施工 / 大营扩建 / 大帐扩建 / 伐木场施工 / 林场扩建 / 锯木厂施工 / 仓库施工 / 市场施工 / 迁移者营地施工 / 采石场施工 / 石料场扩建 / 居所施工 / 石院居所扩建 / 节庆布场 / 采土场施工 / 砖窑施工 / 采矿场施工 / 工坊施工 / 渔场施工 / 熏鱼坊施工 / 种植园施工 / 酒馆施工） | `core/buildMotion.ts`（时间轴）、`models/buildings/{campBuildModel,grandCampBuildModel,greatCampBuildModel,lumberCampBuildModel,timberCampBuildModel,sawmillBuildModel,warehouseBuildModel,marketBuildModel,migrantCampBuildModel,festivalCenterBuildModel,quarryBuildModel,stoneYardBuildModel,residenceBuildModel,stoneResidenceBuildModel,clayPitBuildModel,brickKilnBuildModel,ironMineBuildModel,workshopBuildModel,fisheryBuildModel,smokehouseBuildModel,plantationBuildModel,tavernBuildModel}.ts`（施工骨架，共用件与注册表 `models/buildings/{buildSkeletonKit,buildSkeletons}.ts`）、`render/{assetScene,buildPose}.ts`（挂骨与逐帧姿态）；样张登记在 `core/hex/specimens.ts`；规则与风格见 `docs/20261217-施工动画设计规则.md` |
| 地形素材（素材页「地表」样张；游戏地表的草皮 / 水面 / 草叶 / 小花与镜头 LOD） | `models/terrain/`、`render/{sceneTerrain,terrainSurfaceMaterial,bladeMaterial}.ts`；样张登记在 `core/hex/specimens.ts` |
| 声音 | `audio/`；配乐只产事件，不碰 AudioContext |

加一座建筑：`PLACEABLE_BUILDINGS` + `BUILD_SPECS` + `ui/buildMarks.tsx`，地形条件加 `BuildBlock` 原因，收费写 `cost`。
科技解锁的加 `BUILDING_TECH`；只从升级来的两格版拦 `upgrade-only`、走 `world/systems/build/upgrade.ts`，从 `BuildMenuItem` 排除即可（`menu.blurb` 跟着它报缺键）。
加一项科技：`TECH_SPECS` / `AGE3_TECH_SPECS` + `world/systems/tech.ts` + TradeDock 的科技区；带效果的建筑 / 作物同步登记 `BUILDING_TECH` / `CROP_BY_TECH`。

## 测试

`test/` 只测纯逻辑（node 环境），按 `src/` 分层，一个模块一个文件。世界集成夹具在 `test/world/harness.ts` 与 `world/fixtures.ts`，驱动夹具在 `test/driver/fixtures.ts`。

根目录的跨层守卫：`layers.test.ts` 守 import 方向，`params.test.ts` 与 `golden.test.ts` 守参数表和黄金值，`strings.test.ts` 守读数格式与语种。改参数或生成规则后重跑 `npm run params`，几份生成文件一起提交。

端点键要把 `-0` 与 `0` 归一，否则同一条边会算两条。

## 视觉验收

改取景或配色后截图核对；改几何后看素材页右上角三角形读数。headless Chrome 用独立 `--user-data-dir`，只清理自己启动的实例。建筑素材图用 `npm run shots` 重新生成（页面地址可用 `TENT_AND_EMBER_ASSETS_URL` 换）。
