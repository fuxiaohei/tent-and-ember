import { describe, expect, it } from 'vitest'
import {
  CART_LOAD,
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  START_GAME_SECONDS,
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import { buildBlock, isCampBuilding, type BuildSite } from '@src/game/core/construction'
import { hexDistance, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { routeBetween, routeEdges } from '@src/game/core/hex/roads'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'
import type { GameSave } from '@src/game/core/save'
import type { BrickKilnWork, WorkshopWork } from '@src/game/world/schema'
import { createGameWorld, type GameWorld, type WorldView } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, openCamp, placeCamp } from './harness'

const SEED = 3

/** 主岛营地 + 市场 + 已买 land1 的世界：第二块已解锁，有村民与基础资源 */
function landTown(startSeconds = START_GAME_SECONDS, resources = EMPTY_RESOURCES): GameWorld {
  const world = createGameWorld({
    seed: SEED,
    startSeconds,
    resources: {
      ...resources,
      wood: Math.max(resources.wood, 3000),
      stone: Math.max(resources.stone, 1500),
      food: Math.max(resources.food, 3000),
      fish: Math.max(resources.fish, 1000),
      coin: Math.max(resources.coin, 1500),
    },
  })
  placeCamp(world, openCamp(world.view()))
  world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
  world.tick()
  world.input.buyTech = 'land1'
  world.tick()
  return world
}

/** 在指定地块挑一格能落这座建筑的格子 */
function cellOnParcel(
  view: WorldView,
  parcel: number,
  building: BuildSite['building'],
  extra: readonly BuildSite[] = [],
): TileCoord {
  const sites = [...view.sites, ...extra]
  const cell = view.grid.cells.find((candidate) => {
    if (view.tiles.get(candidate)?.parcel !== parcel) return false
    return buildBlock(building, candidate, view.tiles, sites) === null
  })
  if (cell === undefined) throw new Error(`no spot for ${building} on parcel ${parcel}`)
  return cell
}

function placeOnParcel(world: GameWorld, building: BuildSite['building'], parcel: number): TileCoord {
  const coord = cellOnParcel(world.view(), parcel, building)
  world.input.place = { building, coord }
  world.tick()
  return coord
}

function advanceUntilFinished(world: GameWorld, coords: readonly TileCoord[], maxSteps = 240): void {
  for (let step = 0; step < maxSteps; step++) {
    const sites = world.view().sites
    const allDone = coords.every((coord) => {
      const site = sites.find((entry) => sameCoord(entry.coord, coord))
      return site?.stage === 'finished'
    })
    if (allDone) return
    advanceTo(world, world.view().seconds + 600)
  }
}

/** 在存档上补建成的建筑与仓储；把村民改成去新地干活，避免派工干扰 */
function withWorkSite(
  base: GameSave,
  building: 'brick-kiln' | 'workshop',
  mainStock: Partial<ResourceStock>,
  options: { readonly newWarehouse?: boolean; readonly stored?: number } = {},
): GameWorld {
  const probe = createGameWorld({ save: base })
  const view = probe.view()
  const work = cellOnParcel(view, 2, 'residence')
  const site: BuildSite = {
    building,
    coord: work,
    startedAt: 0,
    workers: base.villagers.slice(0, 3).map((villager) => ({ id: villager.id, arriveAt: 0 })),
    paused: false,
  }
  const mainCandidates = view.grid.cells.filter(
    (cell) =>
      view.tiles.get(cell)?.parcel === 1 &&
      buildBlock('warehouse', cell, view.tiles, [...view.sites, site]) === null,
  )
  let newWh: TileCoord | null = null
  if (options.newWarehouse === true) {
    // 新地仓库挑离砖窑最近的落点：本测要验新地产物送最近的新地仓库
    newWh = view.grid.cells
      .filter(
        (cell) =>
          view.tiles.get(cell)?.parcel === 2 &&
          buildBlock('warehouse', cell, view.tiles, [...view.sites, site]) === null,
      )
      .sort(
        (a, b) =>
          hexDistance(a, work) - hexDistance(b, work) ||
          a.row - b.row ||
          a.col - b.col,
      )[0]!
  }
  // 主岛仓库放得比新地仓库远一些：让「最近仓储」明确落在新地，不靠并列顺序
  const newDistance = newWh === null ? 0 : hexDistance(newWh, work)
  const extras = newWh === null ? [site] : [site, { building: 'warehouse' as const, coord: newWh, startedAt: 0, workers: [], paused: false }]
  const mainWh =
    mainCandidates
      .filter(
        (cell) =>
          buildBlock('warehouse', cell, view.tiles, [...view.sites, ...extras]) === null &&
          hexDistance(cell, work) > newDistance,
      )
      .sort(
        (a, b) =>
          hexDistance(a, work) - hexDistance(b, work) ||
          a.row - b.row ||
          a.col - b.col,
      )[0] ??
    mainCandidates.sort((a, b) => hexDistance(a, work) - hexDistance(b, work))[0]!
  const sites: BuildSite[] = [
    ...base.sites.filter((entry) => isCampBuilding(entry.building)),
    site,
    { building: 'warehouse', coord: mainWh, startedAt: 0, workers: [], paused: false },
  ]
  const warehouses = [
    {
      coord: mainWh,
      building: 'warehouse' as const,
      stock: { ...EMPTY_RESOURCES, ...mainStock },
    },
  ]
  if (newWh !== null) {
    sites.push({ building: 'warehouse', coord: newWh, startedAt: 0, workers: [], paused: false })
    warehouses.push({ coord: newWh, building: 'warehouse', stock: { ...EMPTY_RESOURCES } })
  }
  const villagers = base.villagers.slice(0, 3).map((villager) => ({
    ...villager,
    workplace: work,
  }))
  const now = base.seconds
  const state =
    building === 'brick-kiln'
      ? {
          brickKilns: [
            {
              coord: work,
              rawWood: 0,
              rawClay: 0,
              stored: options.stored ?? 0,
              progress: 0,
              lastAt: now,
            },
          ] satisfies BrickKilnWork[],
        }
      : {
          workshops: [
            {
              coord: work,
              rawWood: 0,
              rawMetal: 0,
              stored: options.stored ?? 0,
              progress: 0,
              lastAt: now,
            },
          ] satisfies WorkshopWork[],
        }
  return createGameWorld({
    save: {
      ...base,
      sites,
      villagers,
      storage: {
        ...base.storage,
        camp: { ...EMPTY_RESOURCES, food: 5000, fish: 500 },
        warehouses,
      },
      consumption: { ...base.consumption, lastMealAt: now },
      ...state,
    },
  })
}

/** 推到车轮把场内存量送出并到货（跨地块路远的车要跑几个游戏小时） */
function deliverStored(world: GameWorld, building: 'brick-kiln' | 'workshop'): void {
  for (let step = 0; step < 48 * 6; step++) {
    advanceTo(world, world.view().seconds + 600)
    const arrived =
      building === 'brick-kiln'
        ? world.view().storage.brick > 0
        : world.view().storage.tools > 0
    if (arrived) return
  }
  throw new Error(`cart from ${building} never arrived`)
}

describe('新土地生活（0.4.4-2）', () => {
  it('新土地上能落住宅与仓库并建成；住宅长出住民，仓库登记为仓储节点', () => {
    const world = landTown()
    const residence = placeOnParcel(world, 'residence', 2)
    const warehouse = placeOnParcel(world, 'warehouse', 2)
    advanceUntilFinished(world, [residence, warehouse])
    const view = world.view()
    const residenceSite = view.sites.find((site) => sameCoord(site.coord, residence))!
    const warehouseSite = view.sites.find((site) => sameCoord(site.coord, warehouse))!
    const residents = view.villagers.filter((villager) => sameCoord(villager.home, residence))
    expect({
      residenceParcel: view.tiles.get(residence)?.parcel,
      warehouseParcel: view.tiles.get(warehouse)?.parcel,
      residenceStage: residenceSite.stage,
      warehouseStage: warehouseSite.stage,
      hasResidents: residents.length > 0,
      warehouseRegistered: view.stores.some((store) => sameCoord(store.coord, warehouse)),
    }).toEqual({
      residenceParcel: 2,
      warehouseParcel: 2,
      residenceStage: 'finished',
      warehouseStage: 'finished',
      hasResidents: true,
      warehouseRegistered: true,
    })
  })

  it('跨地块派工：住新地的人去主岛上班，到岗时间按跨地块路网的边数算', () => {
    const world = landTown()
    const residence = placeOnParcel(world, 'residence', 2)
    advanceUntilFinished(world, [residence])
    const view = world.view()
    const work = cellOnParcel(view, 1, 'warehouse')
    const base = world.save()
    const saved: GameSave = {
      ...base,
      sites: [
        ...base.sites.filter(
          (site) => isCampBuilding(site.building) || sameCoord(site.coord, residence),
        ),
        { building: 'warehouse', coord: work, startedAt: 0, workers: [], paused: false },
      ],
      villagers: [{ ...base.villagers[0]!, home: residence, workplace: null }],
      consumption: { ...base.consumption, lastMealAt: base.seconds },
    }
    const loaded = createGameWorld({ save: saved })
    const target = base.seconds + 60
    advanceTo(loaded, target)
    const after = loaded.view()
    const site = after.sites.find((entry) => entry.building === 'warehouse')!
    const stand = accessTileOf(work, 'warehouse', after.tiles)
    const route = routeBetween(residence, stand, after.roads, after.tiles, false)
    const expected = target +
      (routeEdges(route, residence, stand) * VILLAGER_TILE_GAME_SECONDS) /
        VILLAGER_WORK_WALK_MULTIPLIER
    expect({
      workerCount: site.workers.length,
      workplace: after.villagers[0]?.workplace,
      homeParcel: after.tiles.get(after.villagers[0]!.home)?.parcel,
      workParcel: after.tiles.get(work)?.parcel,
      routeCrosses: new Set(route.map((coord) => after.tiles.get(coord)?.parcel)),
      arriveAt: site.workers[0]?.arriveAt,
      expected,
    }).toEqual({
      workerCount: 1,
      workplace: work,
      homeParcel: 2,
      workParcel: 1,
      routeCrosses: new Set([2, 1]),
      arriveAt: expected,
      expected,
    })
  })

  it('新地砖窑与工坊从主岛仓库取料：只扣主岛仓库的原料，场内原料增加', () => {
    const kilnWorld = withWorkSite(landTown().save(), 'brick-kiln', { wood: 100, clay: 100 })
    for (let round = 0; round < 2; round++) {
      advanceTo(kilnWorld, kilnWorld.view().seconds + 1)
    }
    const kilnView = kilnWorld.view()
    const kiln = kilnView.sites.find((site) => site.building === 'brick-kiln')!.process!
    const kilnStore = kilnView.stores.find((store) => store.building === 'warehouse')!

    const forgeWorld = withWorkSite(landTown().save(), 'workshop', { wood: 100, metal: 100 })
    for (let round = 0; round < 2; round++) {
      advanceTo(forgeWorld, forgeWorld.view().seconds + 1)
    }
    const forgeView = forgeWorld.view()
    const forge = forgeView.sites.find((site) => site.building === 'workshop')!.process!
    const forgeStore = forgeView.stores.find((store) => store.building === 'warehouse')!
    expect({
      kilnRaws: { wood: kiln.raws[0]!.stored, clay: kiln.raws[1]!.stored },
      kilnStore: { wood: kilnStore.stock.wood, clay: kilnStore.stock.clay },
      forgeRaws: { wood: forge.raws[0]!.stored, metal: forge.raws[1]!.stored },
      forgeStore: { wood: forgeStore.stock.wood, metal: forgeStore.stock.metal },
    }).toEqual({
      kilnRaws: { wood: 10, clay: 10 },
      kilnStore: { wood: 90, clay: 90 },
      forgeRaws: { wood: 10, metal: 10 },
      forgeStore: { wood: 90, metal: 90 },
    })
  })

  it('新地产物送货：砖窑送进新地仓库；没有新地仓库时工坊送进主岛仓储', () => {
    const kilnWorld = withWorkSite(landTown().save(), 'brick-kiln', {}, {
      newWarehouse: true,
      stored: 15,
    })
    deliverStored(kilnWorld, 'brick-kiln')
    const kilnView = kilnWorld.view()
    const newWh = kilnView.stores.find(
      (store) => kilnView.tiles.get(store.coord)?.parcel === 2,
    )!
    const mainBrick = kilnView.stores
      .filter((store) => kilnView.tiles.get(store.coord)?.parcel === 1)
      .reduce((sum, store) => sum + store.stock.brick, 0)

    const forgeWorld = withWorkSite(landTown().save(), 'workshop', {}, { stored: 15 })
    deliverStored(forgeWorld, 'workshop')
    const forgeView = forgeWorld.view()
    const mainTools = forgeView.stores
      .filter((store) => forgeView.tiles.get(store.coord)?.parcel === 1)
      .reduce((sum, store) => sum + store.stock.tools, 0)
    const newTools = forgeView.stores
      .filter((store) => forgeView.tiles.get(store.coord)?.parcel === 2)
      .reduce((sum, store) => sum + store.stock.tools, 0)
    // 仓库会顺手给住址货架补货，货架上的那几件也算这车送到的
    const kilnRacks = kilnView.supplies.reduce((sum, supply) => sum + supply.brick, 0)
    const forgeRacks = forgeView.supplies.reduce((sum, supply) => sum + supply.tools, 0)
    expect({
      brickToNew: newWh.stock.brick > 0,
      brickToMain: mainBrick,
      brickTotal: newWh.stock.brick + kilnRacks,
      toolsToMain: mainTools > 0,
      toolsToNew: newTools,
      toolsTotal: mainTools + forgeRacks,
    }).toEqual({
      brickToNew: true,
      brickToMain: 0,
      brickTotal: CART_LOAD,
      toolsToMain: true,
      toolsToNew: 0,
      toolsTotal: CART_LOAD,
    })
  })

  it('新地住民冬天从全城仓储吃饭烧柴：新地没有本地库存也照常扣主岛仓储', () => {
    const winter = 3 * DAYS_PER_SEASON * DAY_GAME_SECONDS
    const world = landTown(winter + 11 * 3600, EMPTY_RESOURCES)
    const view = world.view()
    const residence = cellOnParcel(view, 2, 'residence')
    const base = world.save()
    const camp = base.sites.find((site) => isCampBuilding(site.building))!
    const saved: GameSave = {
      ...base,
      seconds: base.seconds,
      sites: [
        camp,
        { building: 'residence', coord: residence, startedAt: 0, workers: [], paused: false },
      ],
      villagers: base.villagers.slice(0, 2).map((villager) => ({
        ...villager,
        home: residence,
        workplace: null,
      })),
      storage: {
        ...base.storage,
        camp: { ...EMPTY_RESOURCES, food: 100, wood: 100 },
        warehouses: [],
      },
      consumption: { ...base.consumption, lastMealAt: winter + 11 * 3600 },
    }
    const loaded = createGameWorld({ save: saved })
    advanceTo(loaded, winter + 12 * 3600)
    const after = loaded.view()
    expect({
      homeParcel: after.tiles.get(after.villagers[0]!.home)?.parcel,
      storesOnNewLand: after.stores.filter(
        (store) => after.tiles.get(store.coord)?.parcel === 2,
      ).length,
      meal: { at: after.meal.at, food: after.meal.food, wood: after.meal.wood, unfed: after.meal.unfed, cold: after.meal.cold },
      foodSpent: after.storage.food < 100,
      woodSpent: after.storage.wood < 100,
    }).toMatchObject({
      homeParcel: 2,
      storesOnNewLand: 0,
      foodSpent: true,
      woodSpent: true,
    })
    expect(after.meal.at).toBe(winter + 12 * 3600)
    expect(after.meal.food).toBeGreaterThan(0)
    expect(after.meal.wood).toBeGreaterThan(0)
    expect(after.meal.unfed).toBe(0)
    expect(after.meal.cold).toBe(0)
  })
})
