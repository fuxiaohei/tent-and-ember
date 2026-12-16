import { describe, expect, it } from 'vitest'
import { Mesh, Scene } from 'three/webgpu'
import { createVillagerLayer, type WorkSite } from '@src/game/render/sceneVillagers'
import { CART_RADIUS } from '@src/game/models/villager/villagerCart'
import type { TileMap } from '@src/game/core/hex/tiles'
import { createSceneTint } from '@src/game/render/treeMaterial'
import { createGameWorld } from '@src/game/world/gameWorld'
import { buildBlock, totalGameSecondsOf } from '@src/game/core/construction'
import {
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  GAME_SECONDS_PER_REAL_SECOND,
} from '@src/game/core/balance'
import { isWalkable } from '@src/game/core/hex/reach'
import { EMPTY_RESOURCES } from '@src/game/core/resources'

import { neighbors, sameCoord, tileCenter } from '@src/game/core/hex/coords'
import { placeCamp } from '../world/harness'

it('送货车轮随路程滚动，停靠时不空转，收车时连车轴一起摘掉', () => {
  const tiles: TileMap = {
    get: () => ({ inside: true, terrain: 'flat' }),
    withoutElement: () => tiles,
    withElement: () => tiles,
  }
  const scene = new Scene()
  const layer = createVillagerLayer({ scene, tiles, sceneTint: createSceneTint() })
  const from = { col: 0, row: 0 }
  const to = { col: 1, row: 0 }
  const crew = [{ id: 1, seed: 21, name: 'Joe', home: to, workplace: from, mood: 80 }]
  const warehouse: WorkSite = { building: 'warehouse', coord: from, stage: 'finished', working: true, paused: false, workNow: true }
  const step = (phase: number, waiting = false) => {
    layer.setVillagers(crew, [], true, [{ ...warehouse, supplyCart: { from, to, phase, waiting } }])
    layer.advance(0.1)
  }
  const wheels = () => scene.getObjectsByProperty('isMesh', true).find(
    (object) => object instanceof Mesh && object.geometry.name === 'villager-cart-wheels',
  )
  step(0.25)
  const start = wheels()!.rotation.x
  step(0.75)
  const travel = (wheels()!.rotation.x - start) * CART_RADIUS
  step(1, true)
  const stopped = wheels()!.rotation.x
  layer.advance(1)
  const rolled = wheels()!.rotation.x - stopped
  layer.setVillagers(crew, [], true, [warehouse])
  expect({ travel, rolled, detached: !wheels() }).toEqual({
    travel: expect.closeTo(tileCenter(to.col, to.row).x / 2), rolled: 0, detached: true,
  })
  layer.dispose()
})

describe('sceneVillagers 渔场冬季', () => {
  it('湖冻住时渔场工人收竿，春天解冻再上栈桥', () => {
    const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
    const winter = 3 * season
    const spring = 4 * season
    const world = createGameWorld({
      startSeconds: winter - 4 * 3600,
    })
    placeCamp(world)

    const tiles = world.view().tiles
    const lake = world
      .view()
      .grid.cells.find((cell) => buildBlock('fishery', cell, tiles, world.view().sites) === null)!
    world.input.place = { building: 'fishery', coord: lake }
    world.tick()

    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
      world.tick()
    }
    const fisheryOf = (view: ReturnType<typeof world.view>) =>
      view.sites.find((site) => site.building === 'fishery')!
    jumpTo(fisheryOf(world.view()).startedAt! + totalGameSecondsOf('fishery'))
    jumpTo(winter + 8 * 3600)

    const frozen = world.view()
    expect(fisheryOf(frozen).harvest?.target).toBeNull()
    const scene = new Scene()
    const layer = createVillagerLayer({
      scene,
      sceneTint: createSceneTint(),
      tiles: frozen.tiles,
    })
    layer.setVillagers(frozen.villagers, frozen.villageSpots, frozen.villagersOut, frozen.sites)
    const crew = [...frozen.villagers].sort((a, b) => a.id - b.id)
    const groups = layer.villagerGroups()
    const workers = crew.filter(
      (villager) =>
        villager.workplace !== null && sameCoord(villager.workplace, fisheryOf(frozen).coord),
    )
    expect(workers).toHaveLength(2)
    for (const worker of workers) {
      const index = crew.findIndex((villager) => villager.id === worker.id)
      expect(groups[index]?.visible).toBe(false)
    }

    jumpTo(spring + 8 * 3600)
    const thawed = world.view()
    expect(fisheryOf(thawed).harvest?.target).not.toBeNull()
    layer.setVillagers(thawed.villagers, thawed.villageSpots, thawed.villagersOut, thawed.sites)
    // 捞鱼的人回到栈桥；推车的人仍等下一车
    const index = crew.findIndex((villager) => villager.id === workers[0]!.id)
    expect(groups[index]?.visible).toBe(true)
  })
})

describe('sceneVillagers 种植园', () => {
  it('采摘工白天出门，站在田边用摘果动作', () => {
    const world = createGameWorld({
      seed: 77,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20 },
    })
    placeCamp(world)

    const freeAround = (cell: { col: number; row: number }): number =>
      neighbors(cell.col, cell.row).filter(
        (next) =>
          isWalkable(world.view().tiles.get(next)) &&
          !world.view().sites.some((site) => sameCoord(site.coord, next)),
      ).length
    const plantation = world
      .view()
      .grid.cells.filter(
        (cell) => buildBlock('plantation', cell, world.view().tiles, world.view().sites) === null,
      )
      .sort((a, b) => freeAround(b) - freeAround(a))[0]!
    world.input.place = { building: 'plantation', coord: plantation }
    world.tick()
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
      world.tick()
    }
    const farmOf = () => world.view().sites.find((site) => site.building === 'plantation')!
    jumpTo(farmOf().startedAt! + totalGameSecondsOf('plantation'))

    let ready = false
    for (let hour = 0; hour < 72 && !ready; hour++) {
      jumpTo(world.view().seconds + 3600)
      ready =
        farmOf().farm?.target !== null &&
        farmOf().farm?.target !== undefined &&
        world.view().villagersOut
    }
    expect(ready).toBe(true)

    const view = world.view()
    const scene = new Scene()
    const layer = createVillagerLayer({
      scene,
      sceneTint: createSceneTint(),
      tiles: view.tiles,
    })
    layer.setVillagers(view.villagers, view.villageSpots, view.villagersOut, view.sites)
    const crew = [...view.villagers].sort((a, b) => a.id - b.id)
    const groups = layer.villagerGroups()
    const workers = crew.filter(
      (villager) => villager.workplace !== null && sameCoord(villager.workplace, plantation),
    )
    expect(workers).toHaveLength(2)
    const visible = workers.filter((worker) => {
      const index = crew.findIndex((villager) => villager.id === worker.id)
      return groups[index]?.visible === true
    })
    expect(visible).toHaveLength(2)

    // 走一小段后，采摘工到田边
    layer.advance(4)
    const target = farmOf().farm!.target!
    const field = tileCenter(target.col, target.row)
    const nearField = workers.some((worker) => {
      const index = crew.findIndex((villager) => villager.id === worker.id)
      const group = groups[index]!
      return Math.hypot(group.position.x - field.x, group.position.z - field.z) < 1.2
    })
    expect(nearField).toBe(true)
  })
})

describe('sceneVillagers 工作时段', () => {
  it('工人进出看自己那座场的 workNow，不看全村作息', () => {
    const world = createGameWorld({
      startSeconds: 8 * 3600,
      seed: 1,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 100 },
    })
    placeCamp(world)

    const tiles = world.view().tiles
    const warehouseSpot = world
      .view()
      .grid.cells.find((cell) => buildBlock('warehouse', cell, tiles, world.view().sites) === null)!
    world.input.place = { building: 'warehouse', coord: warehouseSpot }
    world.tick()
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
      world.tick()
    }
    const warehouseOf = () => world.view().sites.find((site) => site.building === 'warehouse')!
    jumpTo(warehouseOf().startedAt! + totalGameSecondsOf('warehouse'))

    const view = world.view()
    expect(view.villagersOut).toBe(true)
    const layer = createVillagerLayer({
      scene: new Scene(),
      sceneTint: createSceneTint(),
      tiles,
    })
    const crew = [...view.villagers].sort((a, b) => a.id - b.id)
    const worker = crew.find(
      (villager) => villager.workplace !== null && sameCoord(villager.workplace, warehouseSpot),
    )!
    const groupOf = () =>
      layer.villagerGroups()[crew.findIndex((villager) => villager.id === worker.id)]!
    const sitesWith = (workNow: boolean) =>
      view.sites.map((site) => (site.building === 'warehouse' ? { ...site, workNow } : site))

    // 白天、但这座场不在工作时段：收工进屋
    layer.setVillagers(view.villagers, view.villageSpots, true, sitesWith(false))
    layer.advance(5)
    expect(groupOf().visible).toBe(false)

    // 夜里、但这座场还在工作时段：照样在外面待机
    layer.setVillagers(view.villagers, view.villageSpots, false, sitesWith(true))
    expect(groupOf().visible).toBe(true)
  })
})
