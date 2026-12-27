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
npm run params     # re-export the parameter tables and map-generation golden values
```

Acceptance checks: `typecheck` / `test` / `build`. The home page is `/`.
After changing parameters or generation rules, rerun `npm run params` and commit all generated files together.

## Layout

```
src/
├── main.tsx                 Entry: renders the home hub
├── styles/app.css           Page background, fonts, canvas, hub cards and toolbar
├── strings/                 English and Chinese dictionaries, number formatting, language storage
├── ui/                      Icons, weather / resource icons, language select, dropdowns and option tables
├── pages/home/              Hub shell: HomeView + HUD cards (TimeCard / TileInfoCard / FpsCard),
│                            HomeToolbar (view / time) and SettingsPanel (settings / expand / season / weather) + homePrefs
└── game/
    ├── core/                Rules and values: balance / time / seasons and weather / snow;
    │                        core/hex/ is the hex map (shape / terrain / trees / rocks / fish / deposits / tiles)
    │                        core/hex/grandLand.ts composes the whole 2×2 map by region; core/hex/expand.ts is the three-tier reveal
    ├── models/              Geometry and placement (data only): kit / terrain / nature / villager
    ├── render/              Materials, scene layers and presentation parameters
    └── driver.ts            Driver layer: land + scene + presentation clock (the UI's only interface)

public/                      favicon, fonts and brand assets
scripts/                     params collection/export (see below)
test/                        Mirrors src layers; cross-layer guards at the root
docs/params.json | params.md Auto-generated parameter tables; golden values in test/fixtures/golden.json
```

## Conventions

- **Dependency direction**: `core` does not depend on three / DOM / models / render; `models` depends only on core; `render` depends on models; `driver` depends on render; `pages` gets scene types only through driver. `test/layers.test.ts` guards this.
- **State flow**: the driver owns the map, the scene and the presentation clock. The UI reads `view()` and writes intents into driver methods; it never touches the scene or the map data. State changes arrive as `state-changed` events.
- **Values live only in `core/balance.ts`**: tuning values for time, map, tree/rock density, fish and snow live here; algorithm thresholds, presentation durations, colors and geometry stay in their own modules. Units belong in names (`*GameSeconds` / `*Seconds`).
- **Exported constants**: `npm run params` builds parameter tables from module exports, so private constants are omitted. Do not turn `balance.ts` into a directory.
- **UI copy lives only in `strings/`**: `en.ts` defines the type and `zh-CN.ts` mirrors every key; components only `import { strings }` and never hard-code copy. Do not read copy at module top level; read it inside JSX.
- **Presentation does not enter the world**: seasons, weather, day/night and snow are presentation; the driver keeps only game seconds.
- **Page background**: `#EAEAEA` is defined only in `app.css`; the canvas clears transparently. Desktop first, `body { min-width: 800px }`.
- **Transparent materials**: ground planes and additive materials keep `forceSinglePass`; a second pass adds no pixels, only another draw.

## Where to Change What

| Want to change | Start here |
|---|---|
| Map shape, terrain, trees / rocks / fish | `core/balance.ts`, `core/hex/` (map size presets in `core/hex/mapSize.ts`), `render/terrainPalette.ts` |
| The whole map's per-region composition and the reveal tiers | `core/hex/grandLand.ts`, `core/hex/expand.ts` |
| Time, seasons, day/night, weather, snow | `core/gameTime.ts`, `core/season.ts`, `core/dayPhase.ts`, `core/weather.ts`, `core/snowCover.ts`, `render/dayTint.ts`, `driver.ts` |
| Camera, picking, selection | `render/cameraRig.ts`, `render/scenePointer.ts`, `render/sceneSelection.ts` |
| Scene layers (ground / terrain surface / grid lines / props / weather) | `render/hexGridScene.ts`, `render/scene*.ts` |
| Trees / rocks / terrain geometry | `models/nature/`, `models/terrain/`, `models/kit/` |
| 羊圈与羊群（选址 / 围栏 / 羊的造型与走位） | `core/hex/sheepPen.ts`, `core/hex/grandLand.ts`, `models/nature/sheepPenModel.ts`, `models/villager/sheepModel.ts`, `render/sceneSheepPen.ts`, `render/sheepHerd.ts` |
| 地图外的云海（边界云雾遮挡） | `render/sceneClouds.ts`（摆位 / 密度 / 尺寸分档）、`models/nature/cloudModel.ts`（云团几何） |
| UI, copy, icons | `pages/home/`, `strings/`, `ui/` |

## Tests

`test/` tests pure logic only (node environment), mirrors `src/` layers, one module per file.

Root guards: `layers.test.ts` guards import direction, `params.test.ts` and `golden.test.ts` guard parameter tables and golden map-generation values. The golden fixture pins「同一个 seed 必须长出同一份地图」— regenerate it with `npm run params` when generation rules change on purpose.

## Visual Checks

After changing camera framing or colors, take a screenshot to check; after changing geometry, check the triangle count reported by the scene stats.
