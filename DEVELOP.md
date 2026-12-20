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
npm run params     # re-export the parameter tables and golden world-generation values
npm run shots      # screenshot every building from the assets page into public/images/buildings/
```

Acceptance checks: `typecheck` / `test` / `build`. In development the home page is `/`, the assets page is `/assets.html`, the benchmark page is `/bench.html`, and the map showcase page is `/map.html`.
CI (`.github/workflows/ci.yml`) runs `lint` / `typecheck` / `test` / `build` on pushes to `main` and `dev` and on pull requests.

## Layout

```
src/
├── main.tsx                 Entry: renders the start screen shell
├── styles/app.css           Page background, fonts, canvas and toolbar
├── ecs/                     Resources / services / systems / scheduler (no game coupling)
├── strings/                 English and Chinese dictionaries, number formatting, language storage
├── ui/                      Icons, resource / building icons, dropdowns and save slot rows
├── pages/                   start / home / assets / bench / map
└── game/
    ├── core/                Rules and values: balance / time / seasons and weather / resources /
    │                        construction / villagers / economy / saves; core/hex/ is the hex map
    ├── world/               schema (resource registry) / systems/ (run in array order) /
    │                        view (snapshot types) / readModel (snapshot projection) /
    │                        restore (save restoration) / gameWorld (assembly / saves)
    ├── models/              Geometry and placement (data only): kit / parts / buildings / fields /
    │                        villager / nature / terrain
    ├── render/              Materials, scenes and presentation parameters
    ├── audio/               Music, sound effects, ambience and switches
    └── driver.ts            Driver layer: world + scene + loop + commands / events (the UI's only interface)
        driver/              Type surface and selection read model
        saveStore.ts         localStorage save slots
        saveFile.ts          Save JSON export / import

assets.html                  Assets page entry
bench.html                   Benchmark page entry
map.html                     Map showcase page entry (2×2 preview, outside the game world)
public/                      favicon, fonts, start background, founding illustrations and building assets
scripts/                     params collection/export and assets-page screenshots (see scripts/README.md)
test/                        Mirrors src layers; cross-layer guards at the root
docs/params.json | params.md Auto-generated parameter tables; golden values in test/fixtures/golden.json
tech-preview/                Technical preview pages (not part of build / tests)
```

## Conventions

- **Dependency direction**: `core` does not depend on three / DOM / models / render; `models` depends only on core; `render` depends on models; `world` depends on core and ecs; `driver` depends on world / render; `pages` gets world and scene types only through driver. `test/layers.test.ts` guards this.
- **State flow**: all game state lives in the `ecs/` `Runtime` resources. The UI writes intents into `HostInput`, the world ticks every frame, and the UI reads snapshots from `view()`. Pages do not touch the world directly.
- **ECS has only four pieces**: resources / services / systems / scheduler. Systems declare the resources and services they read or write in their specs; the array in `systems/index.ts` is the execution order. There are no entities, queries, commands or events.
- **Values live only in `core/balance.ts`**: tuning values for time, construction, resources, economy and population live here; algorithm thresholds, presentation durations, colors and geometry stay in their own modules. Units belong in names (`*GameSeconds` / `*Seconds`), derived values are computed on the spot.
- **Exported constants**: `npm run params` builds parameter tables from module exports, so private constants are omitted. The tables read `src/game/<module>.ts` as single files; do not turn `balance.ts` / `construction.ts` into directories.
- **UI copy lives only in `strings/`**: `en.ts` defines the type and `zh-CN.ts` mirrors every key; components only `import { strings }` and never hard-code copy. Do not read copy at module top level; read it inside JSX.
- **Presentation does not enter the world**: seasons, weather, day/night and music are presentation; the world stores only game time. Sound touches Web Audio only inside `audio/`.
- **Page background**: `#EAEAEA` is defined only in `app.css`; the canvas clears transparently. Desktop first, `body { min-width: 800px }`.
- **Brand colors**: the nine `--brand-*` tokens under `:root` in `app.css` (canvas / paper / grass / pine / wood / ember / flag / ink / pennant) are only for the start screen and brand material; map colors live in `models/kit/palette.ts` and the two sets do not mix.
- **Transparent materials**: ground planes and additive materials keep `forceSinglePass`; a second pass adds no pixels, only another draw.
- **Debug bar**: the season / weather debug bar is gated behind `import.meta.env.DEV`; FPS / triangles / draw calls are sampled once per second, and the "Show FPS" setting in the settings modal controls the top card.

## Where to Change What

| Want to change | Start here |
|---|---|
| Map shape, terrain, trees / rocks / fish | `core/balance.ts`, `core/hex/` (map size presets in `core/hex/mapSize.ts`; small 24×30 default, medium 32×40 legacy), `render/terrainPalette.ts` |
| Expanded map, patches, new-land deposits | `core/hex/{mapShape,mapSize,parcels,deposits}.ts`, `world/systems/expansion.ts`, `pages/map/`, `render/sceneProps.ts` |
| Time, seasons, weather, day/night | `core/gameTime.ts`, `core/season.ts`, `core/weather.ts`, `core/dayPhase.ts`, `core/snowCover.ts`, `world/systems/snowCover.ts`, `render/dayTint.ts` |
| Resources, storage, trends | `core/{resources,trend}.ts`, `world/systems/{logistics,consumption}.ts`, `pages/home/ResourceCard.tsx` |
| Home tool racks, warehouse delivery carts | `core/supplies.ts`, `world/systems/supplies.ts`, `render/villagerJobs.ts` |
| Construction, roads, upgrades | `core/construction.ts`, `core/hex/{coverage,reach,roads}.ts`, `world/systems/build/`, `models/buildings/`; camp construction uses the build animation (`render/sceneSites.ts` + `models/buildings/campBuildModel.ts`), sharing flag, ram carving and mat across all three tiers via `models/buildings/campDetails.ts`; extension layouts share `buildExtensionLayout` in `models/buildings/buildSkeletonKit.ts`; base camp placement requires the three starting routes (reachable shore / forest edge / stone edge) |
| Gathering, plantations, sawmill, smokehouse, brick kiln, workshop | `core/hex/harvest.ts`, `core/farm.ts`, `core/sawmill.ts`, `core/smokehouse.ts`, `core/brickKiln.ts`, `core/workshop.ts`, `world/systems/production/` |
| Villagers, mood, leaving, arrivals | `core/villagers.ts`, `core/mood.ts`, `core/efficiency.ts`, `world/systems/{population,migration,mood}.ts`, `render/villager*.ts` |
| Sheep asset (walk / graze / rest; full / shorn fleece) | `core/sheepAction.ts`, `models/villager/sheepModel.ts`, `render/sheepMount.ts` |
| Caravan (walk / rest / camp) | `models/villager/{caravanModel,donkeyModel,donkeyLoad}.ts`, `render/{donkeyMount,sceneCaravan}.ts` |
| Sheep and donkeys: eyes, blinking, ear flicks and gait | `models/villager/animalEyes.ts`, `render/quadrupedGait.ts` |
| Map-preview sheep pens (third and fourth parcels: 4–6 pasture cells at a forest edge, fenced; 3–5 sheep each walk / graze by day and rest at night) | `core/hex/sheepPen.ts`, `models/nature/sheepPenModel.ts`, `render/{sheepHerd,sceneSheepPen}.ts`, `render/hexGridScene.ts`, `pages/map/previewMap.ts`, `pages/map/MapView.tsx` |
| Trade, festivals, petitions, omens | `core/{trade,festival,tax,petition,omen}.ts`, `world/systems/{trade,festival,tech}.ts`, `pages/home/{TradeDock,TownDock}.tsx` |
| Experience, milestones, town founding | `core/{experience,milestones,cityGoals}.ts`, `world/systems/{consumption,milestones,cityGoals,tech}.ts`, `pages/home/{PopulationCard,GoalBar,ChroniclePanel,CityReportPanel}.tsx` |
| UI, copy, icons | `pages/home/`, `strings/`, `ui/` |
| Buildings / villagers / field assets | `models/` and the assets page; building design principles in `game/models/README.md` |
| Build animation assets (assets-page animation previews: camp build / grand camp expansion / great camp expansion / lumber camp build / timber camp expansion / sawmill / warehouse / market / migrant camp / quarry / stone yard expansion / residence / stone residence expansion / festival setup / clay pit / brick kiln / iron mine / workshop / fishery / smokehouse / plantation / tavern / ranch / loom) | `core/buildMotion.ts` (timeline), `models/buildings/{campBuildModel,grandCampBuildModel,greatCampBuildModel,lumberCampBuildModel,timberCampBuildModel,sawmillBuildModel,warehouseBuildModel,marketBuildModel,migrantCampBuildModel,festivalCenterBuildModel,quarryBuildModel,stoneYardBuildModel,residenceBuildModel,stoneResidenceBuildModel,clayPitBuildModel,brickKilnBuildModel,ironMineBuildModel,workshopBuildModel,fisheryBuildModel,smokehouseBuildModel,plantationBuildModel,tavernBuildModel,ranchBuildModel,loomBuildModel}.ts` (build skeletons; shared parts and registry in `models/buildings/{buildSkeletonKit,buildSkeletons}.ts`; `models/buildings/tradeYard.ts` assembles tents, yards and construction stages for the clay and iron chains; `clayYard.ts` and `ironYard.ts` provide their fabrics, materials and tools), `render/{assetScene,buildPose}.ts` (bone mounting and per-frame poses); previews are registered in `core/hex/specimens.ts`; rules and style in `docs/20261217-施工动画设计规则.md` |
| Terrain assets (assets-page "Surface" previews; in-game grass / water / blades / flowers and camera LOD) | `models/terrain/`, `render/{sceneTerrain,terrainSurfaceMaterial,bladeMaterial}.ts`; previews are registered in `core/hex/specimens.ts` |
| Sound | `audio/`; music only produces events and never touches AudioContext directly |

Adding a building: `PLACEABLE_BUILDINGS` + `BUILD_SPECS` + `ui/buildMarks.tsx`, add a `BuildBlock` reason for terrain conditions, and write its `cost`.
For tech-locked buildings add `BUILDING_TECH`; for two-cell versions that only come from upgrades, block `upgrade-only`, route through `world/systems/build/upgrade.ts`, and exclude them from `BuildMenuItem` (`menu.blurb` follows the type and reports missing keys).
Adding a tech: `TECH_SPECS` / `AGE3_TECH_SPECS` + `world/systems/tech.ts` + the tech section of TradeDock; register buildings / crops with effects in `BUILDING_TECH` / `CROP_BY_TECH`.

## Tests

`test/` tests pure logic only (node environment), mirrors `src/` layers, one module per file. World integration fixtures live in `test/world/harness.ts` and `world/fixtures.ts`; driver fixtures live in `test/driver/fixtures.ts`.

Root cross-layer guards: `layers.test.ts` guards import direction, `params.test.ts` and `golden.test.ts` guard parameter tables and golden values, and `strings.test.ts` guards number formatting and languages. After changing parameters or generation rules, rerun `npm run params` and commit all generated files together.

Edge keys must normalize `-0` and `0`, otherwise the same edge is counted twice.

## Visual Checks

After changing camera framing or colors, take a screenshot to check; after changing geometry, check the triangle count at the top right of the assets page. Use a dedicated `--user-data-dir` for headless Chrome and only clean up instances you started. Building preview images are regenerated with `npm run shots` (the page URL can be changed with `TENT_AND_EMBER_ASSETS_URL`).
