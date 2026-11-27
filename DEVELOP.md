# 开发说明

## 命令

```bash
npm install        # 依赖（缓存在项目内 .npm-cache/）
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
```

验收三条：`typecheck` / `test` / `build`。开发时首页是 `/`，素材页是 `/assets.html`。

## 目录

```
src/
├── main.tsx                    入口
├── App.tsx                     页面外壳
├── styles/app.css              底色、字体、画布与工具栏
├── ecs/                        通用 ECS 核心库（零游戏耦合）
├── strings/
│   ├── index.ts                语种选择点：目前导出 en
│   └── en.ts                   全部界面文案（含 tooltip / aria-label）
├── pages/assets/AssetsView.tsx 素材页：侧栏 + 四宫格
├── pages/assets/assets.css     素材页样式
├── pages/assets/main.tsx       素材页入口
├── pages/home/HomeView.tsx     首页：订阅驱动层 + 工具栏 / 信息卡
├── pages/home/HomeToolbar.tsx 左下角工具栏：视角 + 时间控制
├── pages/home/BuildDock.tsx   底部居中建造区：营地卡 → Build 按钮
├── pages/home/BuildProgress.tsx 工地头顶的进度环
├── pages/home/DebugBar.tsx     右上角调试栏（FPS / 三角形 / drawcall + 天气）
├── pages/home/WeatherSelect.tsx 调试栏里的天气下拉
├── pages/home/TileInfoCard.tsx 右下角地块信息：坐标 / 地形
├── pages/home/TimeBar.tsx      左上角时间栏：游戏时钟 + 日历
├── runtime/driver.ts           驱动层：世界 + 场景 + 循环 + 命令 / 事件
├── ui/icons.tsx                图标
├── ui/Dropdown.tsx             自绘下拉：按钮 + 选项列表
├── ui/seasonOptions.ts        季节下拉选项：素材页与调试栏共用
└── game/
    ├── core/hex/coords.ts      六边形坐标（odd-r）
    ├── core/hex/grid.ts        32 × 40 网格与几何数据
    ├── core/hex/mapShape.ts    地图形状：噪声轮廓 + 连通收口（60%–70% 面积）
    ├── core/hex/terrain.ts     每格地形：林片 / 石滩 / 内湖 / 光晕
    ├── core/hex/tiles.ts       坐标 → 格子信息（地形，以后加建筑 / 资源）
    ├── core/hex/tileSelection.ts 点击地块的选中规则
    ├── core/hex/trees.ts       树分布：密林 / 疏林、每格摆 2~5 棵
    ├── core/hex/rocks.ts       石头分布：岩床 2~4 块 / 砾石边 1~2 块
    ├── core/hex/specimens.ts   素材页样张：四张地面（生成器跑出来）+ 基础营地
    ├── core/random.ts          确定性哈希 / 值噪声 / 可回放洗牌
    ├── core/gameTime.ts        游戏时间：1s = 10min / 倍率 / 时钟取整 / 日历（5 天一季）
    ├── core/dayPhase.ts        一天四段：清晨 / 白天 / 黄昏 / 夜晚
    ├── core/construction.ts    营地建造规则：落位 / 阶段 / 朝向
    ├── core/season.ts          四季的顺序 / 默认季节
    ├── core/seed.ts            `?seed=` 解析：数字 / FNV-1a 文字种子
    ├── core/weather.ts         天气档位（sunny / cloudy / rain / snow）与云影覆盖倍率
    ├── world/
    │   ├── schema.ts           资源 / 服务描述符
    │   ├── systems.ts          advanceTime 与调度顺序
    │   └── gameWorld.ts        createGameWorld：输入 / tick / 快照
    └── render/
        ├── cameraRig.ts        正交相机：平移 / 旋转 / 缩放 / 复原
        ├── terrainPalette.ts   地形 → 顶点色
        ├── dayTint.ts          昼夜四套色调与夜色清屏色
        ├── foundationStyle.ts  地基的布局数值
        ├── foundationModel.ts  地基几何：夯土 / 基槽 / 放线桩 / 定位石
        ├── campSiteModel.ts    建造中的营地：骨架 + 半幅帆布 + 半段木栏 + 没挂骨头的图腾柱
        ├── cloudLayout.ts      云影摆位 / 方向 / 速度（纯数学）
        ├── cloudShadows.ts     云影：不规则软边影子在地块上飘
        ├── precipitation.ts   降水：雨丝与雪花，同一套结构换参数
        ├── mapMask.ts          地块遮罩纹理：云影只落在格子上
        ├── lakeMaterial.ts     湖面材质：波光 + 深浅翻色
        ├── lakeShimmer.ts      湖面波光 / 浅水翻色的逐格参数
        ├── treeModel.ts        树几何（树干 + 层叠树冠 + 影子）
        ├── treeMaterial.ts     树冠风摆 + 换季混色材质
        ├── treeSeasons.ts      四季树色
        ├── rockModel.ts        石头几何（巨石 + 碎石 + 影子）
        ├── shadow.ts           贴地软阴影材质
        ├── layers.ts           贴地阴影 / 网格线的共用层高
        ├── buildingStyle.ts    建筑共用工艺：配色 / 假光照 / 几何零件
        ├── buildingMount.ts    建筑材质 / 火堆光晕 / 火焰节奏
        ├── tentModel.ts        帐篷几何（七档帆布 + 门帘风摆）
        ├── campStyle.ts        基础营地的布局（含栏内幼树的摆位）
        ├── campModel.ts        基础营地几何（帐篷 / 木栏 / 火堆 / 旗 / 图腾柱）
        ├── totemModel.ts       图腾柱几何（短桩 + 带角兽骨 + 压脚石）
        ├── swayMaterial.ts     旗面与门帘的风摆材质
        ├── flagMaterial.ts     旗面风摆（旗子那一档风）
        ├── assetScene.ts       素材页的单个展示格
        └── hexGridScene.ts     three 场景（WebGPU）

assets.html                     素材页入口
public/favicon.svg
public/fonts/                  Baloo 2（OFL）
test/                          coords / grid / mapShape / terrain / tiles / props / specimens / seed / gameTime / dayPhase / construction / season / lakeShimmer / driver / cloudLayout / precipitation / mapMask / cameraRig / terrainPalette / tileSelection / strings / ecs / world
```

## 约定

- 游戏状态都在 `src/ecs/` 的 `World` 里：驱动层往 `input` 填意图、每帧调 `tick()`、从 `view()` 读快照；
  场景和 UI 不直接读写 `World`。
- `runtime/driver.ts` 是 UI 与世界之间的唯一接口：`view()` 读快照、具名命令改状态、`onEvent` 收事件、
  `onFrame` 收每帧快照；世界循环与场景生命周期也在 driver。新行为先加进 driver，不往 HomeView 堆。
- 地图形状放 `Grid` 资源，坐标 → 格子信息放 `Tiles` 资源；场景与 UI 一律按坐标查 `TileMap.get()`。
- `core/hex/` 只写纯函数，不依赖 three / DOM；three 只在 `render/`，统一从 `three/webgpu` 导入。
- 地形分布在 `core/hex/terrain.ts` 生成，颜色只在 `render/terrainPalette.ts` 映射；同一 seed 决定形状与地形。
- 树与石头由 `core/hex/trees.ts` / `rocks.ts` 生成，地图与素材页共用同一份位置数据；模型在 `render/treeModel.ts` / `rockModel.ts`。
- 素材页是独立入口 `assets.html`，展示四种地面样张与基础营地；船 / 居民不进这张页面。左侧栏按分组手风琴折叠（一次展开一组），默认收起；`?asset=` 指定的那件所在组自动展开。季节下拉在页头右侧，换了季节后地面与森林样本的树冠一起重建。
- 素材页的建筑样张能切建造阶段（地基 / 建造中 / 建成）：页头右侧三个图标按钮，只在选中建筑样张时出现；场景走 `render/assetScene.ts` 的 `setStage`，三态几何分别是 `render/foundationModel.ts` / `render/campSiteModel.ts` / `render/campModel.ts`，阶段顺序取自 `core/construction.ts` 的 `SITE_STAGES`。
- 素材页的页面状态全写在地址栏里：`asset` 哪一件、`season` 哪一季、`time` 白天还是夜里、`stage` 建造到哪一步；读写在 `pages/assets/assetQuery.ts`（认不出的值落回缺省），换样张 / 换季 / 切昼夜 / 切阶段都即时反映到 query，刷新与分享能回到同一屏。
- 季节是表现层：首页调试栏与素材页页头各有一个季节下拉（选项共用 `ui/seasonOptions.ts`），地面色与树冠色按当季重算；季节不进世界状态，和天气一样由驱动层转给场景；每 5 个游戏日换一季（`core/gameTime.ts` 的 `calendarAt`），换季点首页自动走换季路径，调试栏下拉是临时预览。
- 界面文案只住 `src/strings/en.ts`，组件一律 `import { strings } from '@src/strings'`，不写字面量。
- 相机固定 35° 俯角、45° 方位角；1× 时一格对边宽度 70px；缩放 0.5×–3×。
- 页面底色 `#EAEAEA` 只在 `app.css` 定义，画布透明清屏。
- 点击地块在右下角看坐标与地形，选中格有一圈 slate-400 描边（3px）：点同一格收起，点别的格换过去，点空白保持原样。
- 驱动层的 rAF 推进世界并驱动场景动画；场景不自己开循环，只在尺寸变化与视角交互后重绘。
- 桌面优先，`body { min-width: 800px }`。

## ECS 核心库

- 描述符：`Component` / `Tag` / `Resource` / `event` / `Service`，id 统一 `Game/` 前缀。
- 系统：`System(id, spec, run)`，`spec` 决定 body 能看见什么；写资源 / 发事件 / 出命令都要先声明。
- 命令：`commandPermissions(...)` + `commands.spawn / addTag / ...`，`applyDeferred()` 或帧末落库。
- 运行时：`Runtime.make({ resources, services })`，`runtime.tick(schedule(...))`。
- 宿主读事件：`runtime.events(descriptor)`，只读；宿主写世界只经过 `HostInput` 服务。
- 当前游戏世界只用到资源 / 服务与 `advanceTime` 一个系统；实体 / 查询 / 命令 / 事件等能力先留在 `ecs/`，等建筑 / 居民版本接入世界时再启用。

## 常见改动

- 网格尺寸：`GRID_FRAME`（`core/hex/grid.ts`）—— 开局生成地图形状放进世界的 `Grid` 资源，场景从快照读。
- 地图形状：`DEFAULT_MAP_SEED` 与 `AREA_FRACTION`（`core/hex/mapShape.ts`）；同 seed 永远同一张图。
- 地图种子：首页 `?seed=123` 用数字，`?seed=cove` 走 FNV-1a；缺省固定值（`core/seed.ts`）。
- 驱动层：`runtime/driver.ts` 的命令 / 事件 / 帧步进；新玩法操作先加这里，HomeView 只接事件。
- 时间轴：1× 现实 1 秒 = 游戏 10 分钟，倍率 1× / 2× / 4×，可暂停；时钟按 10 分钟整点显示，08:00 开局（`core/gameTime.ts`）；暂停与倍率按钮在左下工具栏，树摆也跟倍率走（暂停冻住）。左上角时钟旁是日历（`calendarAt`）：5 天一季、四季一年，读数如 `Spring D1/5 · Y1`，季节标签跟画面（调试栏下拉可临时切）。
- 昼夜：一天分清晨 / 白天 / 黄昏 / 夜晚（`core/dayPhase.ts`：05:00–06:00 / 06:00–17:00 / 17:00–18:00 / 18:00–05:00）；四套色调在 `render/dayTint.ts`，乘在地面 / 树 / 湖 / 石头与网格线上，夜里清屏色不透明、白天透明露出页底；场景入口是 `hexGridScene` 的 `setTime`，驱动层每帧把游戏总秒数交给场景。
- 建造：这一版只有营地一座 —— 规则在 `core/construction.ts`（陆地、无树石、还没营地；地基 / 骨架各 1 小时，1× 下各 6 秒），世界入口是 `input.place` + `Game/PlaceCamp`，读模型把阶段算进 `view().sites`；场景 `setSites` 按阶段换几何、`setBuildMode` 画跟鼠标的虚影（绿 / 红）；点不能落的格子时驱动层发 `build-blocked`（带坐标与 `CampBlock` 原因），页面用 `anchorOf` 把气泡钉在格子正上方、1.8 秒自收，镜头移动时跟着重算；施工中 `BuildProgress` 在工地头顶挂一圈进度环（进度来自 `view().sites[].progress`，锤子 CSS 抡动），建成即收起；底部居中的 `BuildDock` 是入口：营地建成前是一张建造卡（放置模式上方挂一条提示），建成后收成一个 Build 按钮，点开是建造选择框（这一版只有 Coming soon）；营地在夜里点亮火堆。
- 地形分布：`core/hex/terrain.ts` 顶部调参区（林片 / 石滩 / 内湖 / 光晕的密度与半径）。
- 格子信息：`core/hex/tiles.ts` 的 `TileInfo`；加建筑 / 资源字段只改这里，查询仍走 `TileMap.get()`。
- 地形颜色：`render/terrainPalette.ts` 的 `TERRAIN_COLORS` 与两档按格变体；空地另有秋 / 冬两套淡色（`FLAT_*`）。
- 湖面：`render/lakeShimmer.ts` 的波光相位 / 频率与翻色区间；材质在 `render/lakeMaterial.ts`，时间跟树摆同一个时钟（倍速 / 暂停一起走）。
- 素材样张：`core/hex/specimens.ts` 的 `SHEET` / `ROCK_SHOWCASE_COUNT` / `buildBuildingSpecimens`；改展示哪几件先动这里。
- 营地素材：布局在 `render/campStyle.ts`（帐篷 / 两段木栏 / 火堆 / 旗杆 / 图腾柱的位置与尺寸，`SAPLINGS` 是栏内三棵幼树的摆位），造型在 `render/campModel.ts` 与 `render/totemModel.ts`；火光材质与火焰节奏在 `render/buildingMount.ts`。
- 幼树不是营地几何的一部分：两个场景都拿 `SAPLINGS` 走 `render/treeModel.ts` 的 `buildTreeBatch`，与地图的林子同一份画法，因此会摆、会跟着换季变色（素材页在建成态画，首页挂在工地那一组里）。
- 素材页昼夜：`render/assetScene.ts` 的 `setNight`；天色、顶点色冷调、描边与清屏色在同文件顶部常量，火光强度在 `render/buildingMount.ts` 的 `FIRE_GLOW`。
- 季节：树色在 `render/treeSeasons.ts`，地面季节变换在 `render/terrainPalette.ts` 的 `SEASON_GROUND_SHIFT`（石滩只跟两成，湖在冬天冻成冰色、冰面停波光与翻色并带一层静止雪斑）；换季按 `core/season.ts` 的 `SEASON_FADE_SECONDS` 淡过去，顶点色存 `color` / `colorNext` 两份、材质按 `seasonBlend` 混，过渡中再换会先停在当前画面；素材页走 `render/assetScene.ts` 的 `setSeason`，首页走 `render/hexGridScene.ts` 的 `setSeason`（含湖面翻色的一对水色）；调试栏入口在 `pages/home/DebugBar.tsx`。
- 营地三角形预算：整座营地约 3.0k（素材页右上角读数，含栏内三棵树），帐篷布条的颜色在 `render/tentModel.ts` 的 `CLOTH_STRIPS`，条数由 `campStyle.ts` 的 `TENT.sides` 决定。
- 树 / 石头外观：`render/treeModel.ts` / `render/rockModel.ts` 顶部常量与几何函数。
- 素材三角形预算：树冠两侧数 / 影子层数、碎石数量已按原模型的 60%–70% 收过；再调先看素材页右上角读数。
- 素材页样式：`pages/assets/assets.css`；入口 `assets.html` 已登记在 `vite.config.ts` 的 build input。
- 1× 刻度：`TILE_WIDTH_PX`（`hexGridScene.ts`）。
- 视角与缩放范围：`cameraRig.ts` 顶部常量。
- 配色：页面底色改 `--page-bg`，网格线 / 轮廓色改 `hexGridScene.ts` 顶部常量。
- 天气档位：`core/weather.ts` 的 `WEATHERS` 与 `WEATHER_FADE_SECONDS`；标签在 `strings/en.ts` 的 `weather.name`，图标在 `pages/home/WeatherSelect.tsx`。
- 云影：`render/cloudLayout.ts` 的排布 / 半径 / 速度（2.0–4.8 世界单位 / 缩放秒，1× 下等于现实秒）/ 方向；形状与透明度在 `render/cloudShadows.ts`，贴地绘制、遮罩边缘羽化；非晴天淡入、晴天淡出（1.6 秒，按现实秒），每次从晴天完整切回来重掷一套。雨天与雪天覆盖比多云多两成，倍率由 `core/weather.ts` 的 `cloudCoverageOf` 给。
- 降水：`render/precipitation.ts` 的 `KINDS` 表按种类给参数（每格片数 / 落速 / 大小 / 斜度 / 颜色 / 摇摆）；雨是斜落的短线，雪是慢落带横向摇摆的小点。只在地块格子上撒点，淡入淡出与云影同一时长。
- 界面文案：`src/strings/en.ts`；新增文案先登记再在组件里引用。
- 字体：`app.css` 的 `@font-face` 与 `--font-ui`。

## 测试

`test/` 只测纯逻辑（node 环境）：

- `hexCoords` / `hexGrid`：相邻两格共用同一条边、地块内部线 / 轮廓线不重不漏、世界坐标反查格子；
- `mapShape`：同 seed 同集合、面积 60%–70%、单连通、包围盒包住所有格子；
- `terrain`：同 seed 同地形、绿阶 / 石滩 / 内湖的结构与连通、白色空地占比；
- `tiles`：地块内地形读取、地块外 `inside=false`、帧外查不到、帧内全覆盖；
- `specimens`：四张地面样张的 id / 地形 / 树石数量、每次生成一致；
- `seed`：数字 / 文字 / 空 query 的种子解析与默认值；
- `gameTime`：倍率推进、暂停、10 分钟取整、跨天回绕；
- `dayPhase`：四段的整点边界、清晨 / 黄昏进度、跨天回绕；
- `construction`：营地可落 / 不可落、两段建造时长、朝向稳定；
- `driver`：不挂场景的同步步进、倍率 / 暂停恢复、选格切换；
- `lakeShimmer`：波光属性对齐、深水不翻色、同一时刻翻色比例；
- `precipitation`：单帧下落超过落区高度时，雨丝仍回到地面以上；
- `cloudLayout`：同 seed 摆位稳定、影子越界绕回、雨天覆盖比多云多两成、雪天云量与雨天一样；
- `mapMask`：遮罩分辨率与边缘羽化；
- `terrainPalette`：flat / lake 两档按格五五开、同 seed 稳定、明暗顺序、秋转暖冬转冷且石头几乎不动、冬天湖冻成冰色；
- `season`：只有冬天冻水（湖 / 深水冻住、陆地不冻）；
- `tileSelection`：点同格收起、点别的格换过去、点空白保持；
- `cameraRig`：相机刻度与范围；
- `ecs`：核心库的实体 / 查询 / 命令 / 回滚 / 事件 / 时钟；
- `world`：时间推进、宿主输入清零、快照复用。

端点键要把 `-0` 与 `0` 归一，否则同一条边会被算成两条。

## 视觉验收

改取景或配色后截图核对；用 headless Chrome 时带独立 `--user-data-dir`，只清自己启动的实例。