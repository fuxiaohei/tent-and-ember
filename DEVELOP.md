# Development Guide

## Commands

```bash
npm install        # dependencies (cached in the project's .npm-cache/)
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

Acceptance checks: `typecheck` / `test` / `build`. The home page is `/`.

## Layout

```
src/
├── main.tsx                 Entry: renders the home hub
├── styles/app.css           Page background, fonts, canvas, hub cards and toolbar
├── strings/                 English and Chinese dictionaries, number formatting, language storage
├── ui/                      Icons, weather / resource icons, language select, dropdowns and option tables
├── pages/home/              Hub shell: HomeView + HUD cards (TimeCard / ResourceCard / VillagerCard / TileInfoCard / FpsCard),
│                            HomeToolbar (view / time) and SettingsPanel (settings / expand / season / weather) + homePrefs;
│                            VillagerModal (per-villager work assignment / recall)
└── game/
    ├── core/                Rules and values: balance / resources / time / seasons and weather / snow / villagers / gather / work / needs / construction;
    │                        core/hex/ is the hex map (shape / terrain / trees / rocks / fish / deposits / tiles)
    │                        core/hex/grandLand.ts composes the whole 2×2 map by region; core/hex/expand.ts is the three-tier reveal
    │                        core/hex/reach.ts is walkability (water / trees / rocks / mines block) and shortest-walk routing
    │                        core/hex/roads.ts is the road network (pave at placement, road-first routing)
    ├── models/              Geometry and placement (data only): kit / parts / terrain / nature / buildings / villager
    ├── render/              Materials, scene layers and presentation parameters
    └── driver.ts            Driver layer: land + scene + world clock + gather settlement (the UI's only interface)

public/                      favicon, fonts and brand assets
test/                        Mirrors src layers; cross-layer guards at the root
docs/plans/                  Age design, the 0.1.x roadmap and per-slice plans (ages.md)
docs/screenshots/            README screenshots
```

## Conventions

- **Dependency direction**: `core` does not depend on three / DOM / models / render; `models` depends only on core; `render` depends on models; `driver` depends on render; `pages` gets scene types only through driver. `test/layers.test.ts` guards this.
- **State flow**: the driver owns the map, the scene and the presentation clock. The UI reads `view()` and writes intents into driver methods; it never touches the scene or the map data. State changes arrive as `state-changed` events.
- **Values live only in `core/balance.ts`**: tuning values for time, map, tree/rock density, fish, snow and starting stock live here; algorithm thresholds, presentation durations, colors and geometry stay in their own modules. Units belong in names (`*GameSeconds` / `*Seconds`). Do not turn `balance.ts` into a directory.
- **UI copy lives only in `strings/`**: `en.ts` defines the type and `zh-CN.ts` mirrors every key; components only `import { strings }` and never hard-code copy. Do not read copy at module top level; read it inside JSX.
- **Presentation does not enter the world**: seasons, weather, day/night and snow are presentation; the driver keeps only game seconds.
- **Page background**: `#EAEAEA` is defined only in `app.css`; the canvas clears transparently. Desktop first, `body { min-width: 800px }`.
- **Transparent materials**: ground planes and additive materials keep `forceSinglePass`; a second pass adds no pixels, only another draw.

## Where to Change What

| Want to change | Start here |
|---|---|
| Map shape, terrain, trees / rocks / fish | `core/balance.ts`, `core/hex/` (map size presets in `core/hex/mapSize.ts`), `render/terrainPalette.ts` |
| 库存（资源种类 / 开局值 / 调试预览） | `core/resources.ts`, `core/balance.ts`（`DEFAULT_STOCK`）, `game/driver.ts` |
| The whole map's per-region composition and the reveal tiers | `core/hex/grandLand.ts`, `core/hex/expand.ts` |
| Time, seasons, day/night, weather, snow | `core/gameTime.ts`, `core/season.ts`, `core/dayPhase.ts`, `core/weather.ts`, `core/snowCover.ts`, `render/dayTint.ts`, `driver.ts` |
| Camera, picking, selection | `render/cameraRig.ts`, `render/scenePointer.ts`, `render/sceneSelection.ts` |
| Scene layers (ground / terrain surface / grid lines / props / weather) | `render/hexGridScene.ts`, `render/scene*.ts` |
| Trees / rocks / terrain geometry | `models/nature/`, `models/terrain/`, `models/kit/` |
| 羊圈与羊群（选址 / 围栏 / 羊的造型与走位） | `core/hex/sheepPen.ts`, `core/hex/grandLand.ts`, `models/nature/sheepPenModel.ts`, `models/villager/sheepModel.ts`, `render/sceneSheepPen.ts`, `render/sheepHerd.ts` |
| 村民与派工采集（人 / 任务 / 工种循环 / 自动选格 / 8 格采集范围 / 就近放下 / 吃饭烧柴与吃饱烤火 / 冬日封湖与雪天减速） | `core/villagers.ts`, `core/gather.ts`, `core/work.ts`, `core/needs.ts`, `game/driver.ts`, `pages/home/VillagerCard.tsx`, `pages/home/VillagerModal.tsx` |
| 建造与目标（建筑表 / 施工进度 / 床位 / 放下点 / 采集锚点与范围圈 / 建筑摆件 / 落位铺路与土路 / 目标清单与升营开窗） | `core/construction.ts`, `core/hex/coverage.ts`, `core/hex/roads.ts`, `core/balance.ts`（`BUILDING_SPECS` / `GATHER_RANGE_TILES` / `ROAD_SHORTCUT_*`）, `models/buildings/`, `models/nature/roadModel.ts`, `render/sceneBuildings.ts`, `render/coverageOutline.ts`, `game/driver.ts`, `pages/home/TileInfoCard.tsx`, `pages/home/GoalCard.tsx` |
| 村民素材与动作（造型 / 行头 / 工具 / 关节动作 / 走位） | `models/villager/`（villagerModel / Style / Recipe / Tool）, `render/villagerMount.ts`, `render/villagerWalker.ts`, `render/sceneVillagers.ts` |
| 营地住处（帐篷 / 木栏 / 篝火摆件、火苗 / 光池 / 门窗暖光 / 光晕、门口 / 作息 / 闲逛） | `models/nature/campModel.ts`, `models/parts/tent*.ts`, `models/parts/fire.ts`, `render/fireMaterial.ts`, `core/villagers.ts`（`villagersOutAt` / `homeSpots`）, `game/driver.ts` |
| 地图外的云海（边界云雾遮挡） | `render/sceneClouds.ts`（摆位 / 密度 / 尺寸分档）、`models/nature/cloudModel.ts`（云团几何） |
| UI, copy, icons | `pages/home/`, `strings/`, `ui/` |

## Tests

`test/` tests pure logic only (node environment), mirrors `src/` layers, one module per file.

Root guards: `layers.test.ts` guards import direction. 同一个 seed 必须长出同一份地图：生成用例都钉固定 seed，改生成规则时逐条看断言。

## Visual Checks

After changing camera framing or colors, take a screenshot to check; after changing geometry, check the triangle count reported by the scene stats.
