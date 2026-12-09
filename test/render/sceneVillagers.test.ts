import { describe, expect, it } from 'vitest'
import { Scene } from 'three/webgpu'
import { createVillagerLayer } from '@src/game/render/sceneVillagers'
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
import { accessTileOf } from '@src/game/core/hex/coverage'
import { festivalTileOf } from '@src/game/core/hex/festivalTile'
import { workerSpot } from '@src/game/core/villagers'
import {
  hexDistance,
  neighbors,
  sameCoord,
  tileAt,
  tileCenter,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { openCamp, placeCamp } from '../world/harness'

interface WanderRun {
  /** 每次从屋里露面的时刻（场景秒）：开局一批、天亮再来一批 */
  readonly exits: readonly number[]
  /** 每次起步的时刻 */
  readonly starts: readonly number[]
  /** 每人每一跳的时长，按村民 id 排 */
  readonly hops: readonly (readonly number[])[]
  /** 暂停一秒（advance(0)）后位置的最大偏移 */
  readonly pausedDrift: number
}

/** 跑一局「营地建成后的闲逛」，按帧记录村民的走停时刻 */
function wanderRun(mapSeed: number, seconds: number): WanderRun {
  const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 8 * 3600, seed: mapSeed })
  placeCamp(world, openCamp(world.view()))
  const scene = new Scene()
  const layer = createVillagerLayer({
    scene,
    sceneTint: createSceneTint(),
    tiles: world.view().tiles,
  })
  // 村民的分组按村民 id 排
  const groups = () => layer.villagerGroups()
  const exits: number[] = []
  const starts: number[] = []
  const hops: number[][] = []
  const seen = new Map<number, boolean>()
  const moving = new Map<number, boolean>()
  const last = new Map<number, { x: number; z: number }>()
  const hopStart = new Map<number, number>()
  const dt = 1 / 60
  let t = 0
  for (let frame = 0; frame < seconds / dt; frame++) {
    world.input.realSeconds = dt
    world.tick()
    const view = world.view()
    layer.setVillagers(view.villagers, view.villageSpots, view.villagersOut, view.sites)
    layer.advance(dt * view.speed)
    t += dt * view.speed
    for (const [id, group] of groups().entries()) {
      const wasSeen = seen.get(id) ?? false
      if (!group.visible) {
        seen.set(id, false)
        moving.set(id, false)
        last.delete(id)
        continue
      }
      if (!wasSeen) {
        seen.set(id, true)
        exits.push(t)
      }
      const at = { x: group.position.x, z: group.position.z }
      const from = last.get(id)
      if (from !== undefined) {
        const now = Math.hypot(at.x - from.x, at.z - from.z) > 0.005
        if (now !== (moving.get(id) ?? false)) {
          if (now) {
            starts.push(t)
            hopStart.set(id, t)
          } else {
            hops[id] ??= []
            hops[id]!.push(t - (hopStart.get(id) ?? t))
          }
          moving.set(id, now)
        }
      }
      last.set(id, at)
    }
  }
  const frozen = groups().map((group) => ({ x: group.position.x, z: group.position.z }))
  for (let frame = 0; frame < 60; frame++) layer.advance(0)
  const pausedDrift = Math.max(
    0,
    ...groups().map((group, index) =>
      Math.hypot(group.position.x - frozen[index]!.x, group.position.z - frozen[index]!.z),
    ),
  )
  return { exits, starts, hops, pausedDrift }
}

/** 把一串时刻按「间隔 <3 秒算一批」聚类 */
function batches(times: readonly number[]): readonly (readonly number[])[] {
  const groups: number[][] = []
  for (const time of [...times].sort((a, b) => a - b)) {
    const last = groups[groups.length - 1]
    if (last !== undefined && time - last[last.length - 1]! < 3) last.push(time)
    else groups.push([time])
  }
  return groups
}

describe('sceneVillagers 多座住址', () => {
  it('营地与居住营地各住各的：白天在自家附近，夜里都回屋', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 77, startSeconds: 16 * 3600 })
    const freeAround = (coord: { col: number; row: number }): number => {
      const view = world.view()
      return neighbors(coord.col, coord.row).filter(
        (next) =>
          isWalkable(view.tiles.get(next)) &&
          !view.sites.some((site) => sameCoord(site.coord, next)),
      ).length
    }
    placeCamp(world, openCamp(world.view()))

    const built = world.view()
    const home = built.grid.cells
      .filter((cell) => buildBlock('residence', cell, built.tiles, built.sites) === null)
      .sort((a, b) => freeAround(b) - freeAround(a))[0]!
    world.input.place = { building: 'residence', coord: home }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('residence') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

    const view = world.view()
    expect(view.villagers).toHaveLength(8)
    const scene = new Scene()
    const layer = createVillagerLayer({
      scene,
      sceneTint: createSceneTint(),
      tiles: view.tiles,
    })
    const step = (seconds: number): void => {
      const dt = 1 / 60
      for (let t = 0; t < seconds; t += dt) {
        world.input.realSeconds = dt
        world.tick()
        const next = world.view()
        layer.setVillagers(next.villagers, next.villageSpots, next.villagersOut, next.sites)
        layer.advance(dt * next.speed)
      }
    }
    step(4)

    const crew = [...view.villagers].sort((a, b) => a.id - b.id)
    const groups = layer.villagerGroups()
    expect(groups).toHaveLength(8)
    for (const [index, group] of groups.entries()) {
      expect(group.visible).toBe(true)
      const home = tileCenter(crew[index]!.home.col, crew[index]!.home.row)
      expect(
        Math.hypot(group.position.x - home.x, group.position.z - home.z),
      ).toBeLessThan(2.5)
    }

    // 到 19:00：所有人都回自己家，场景里一个也不剩
    const now = world.view().seconds
    const target = Math.floor(now / 86400) * 86400 + 19 * 3600
    world.input.realSeconds =
      (target - now) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
    world.tick()
    expect(world.view().villagersOut).toBe(false)
    step(10)
    expect(groups.every((group) => !group.visible)).toBe(true)
  })
})

describe('sceneVillagers 渔场冬季', () => {
  it('湖冻住时渔场工人收竿，春天解冻再上栈桥', () => {
    const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
    const winter = 3 * season
    const spring = 4 * season
    const world = createGameWorld({
      frame: GRID_FRAME,
      startSeconds: winter - 4 * 3600,
    })
    placeCamp(world)

    const tiles = world.view().tiles
    const lake = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('fishery', cell, tiles, world.view().sites) === null,
      )!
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
      frame: GRID_FRAME,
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
      .grid.cells.filter((cell) => buildBlock('plantation', cell, world.view().tiles, world.view().sites) === null)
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
      ready = farmOf().farm?.target !== null && farmOf().farm?.target !== undefined && world.view().villagersOut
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

describe('sceneVillagers 闲逛节奏', () => {
  it('出门不齐步涌出、走停按人错开：开局与天亮每批四人先后露面，白天没有三人同拍起步', () => {
    for (const mapSeed of [12345, 999]) {
      const { exits } = wanderRun(mapSeed, 150)
      const outings = batches(exits)
      expect(outings.length).toBeGreaterThanOrEqual(2)
      for (const outing of outings) {
        expect(outing).toHaveLength(4)
        const spread = outing[3]! - outing[0]!
        expect(spread).toBeGreaterThanOrEqual(0.3)
        expect(spread).toBeLessThanOrEqual(2.5)
      }
    }

    for (const mapSeed of [12345, 999]) {
      const { starts, hops } = wanderRun(mapSeed, 55)
      // 没有三人同拍起步（两个挨着没关系）
      for (let i = 2; i < starts.length; i++) {
        expect(starts[i]! - starts[i - 2]!).toBeGreaterThan(0.2)
      }
      // 每跳长短按人不同：跳的平均时长（不数出门那一跳）两两拉开
      const means = hops.map((list) => {
        const ring = list.slice(1)
        return ring.reduce((sum, value) => sum + value, 0) / ring.length
      })
      expect(Math.max(...means) - Math.min(...means)).toBeGreaterThanOrEqual(0.12)
    }
  })

  it('暂停时村民冻住：场景秒不走，位姿一帧都不动', () => {
    expect(wanderRun(12345, 20).pausedDrift).toBe(0)
  })
})

describe('sceneVillagers 暂停回住址', () => {
  it('暂停后工人沿路走回自家，白天在家门口附近闲逛', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 77, startSeconds: 8 * 3600 })
    const view = (): ReturnType<typeof world.view> => world.view()
    const camp = placeCamp(world, openCamp(world.view()))

    // 伐木场挑离营地最近的一格：回家的路短，测试跑得快
    const lumber = view()
      .grid.cells.filter(
        (cell) => buildBlock('lumber-camp', cell, view().tiles, view().sites) === null,
      )
      .sort(
        (a, b) =>
          Math.abs(a.col - camp.col) + Math.abs(a.row - camp.row) -
          (Math.abs(b.col - camp.col) + Math.abs(b.row - camp.row)),
      )[0]!
    world.input.place = { building: 'lumber-camp', coord: lumber }
    world.tick()
    const siteOf = (): ReturnType<typeof world.view>['sites'][number] =>
      view().sites.find((site) => site.building === 'lumber-camp')!
    world.input.realSeconds =
      (siteOf().startedAt! + totalGameSecondsOf('lumber-camp') - view().seconds) /
      (GAME_SECONDS_PER_REAL_SECOND * view().speed)
    world.tick()

    const scene = new Scene()
    const layer = createVillagerLayer({
      scene,
      sceneTint: createSceneTint(),
      tiles: view().tiles,
    })
    const dt = 1 / 60
    const step = (seconds: number): void => {
      for (let t = 0; t < seconds; t += dt) {
        const next = view()
        layer.setVillagers(next.villagers, next.villageSpots, next.villagersOut, next.sites)
        layer.advance(dt * next.speed)
      }
    }
    // 先让工人走到岗上
    step(3)
    const crew = [...view().villagers].sort((a, b) => a.id - b.id)
    const workerIds = siteOf().workers.map((worker) => worker.id)
    expect(workerIds).toHaveLength(2)

    world.input.sitePause = { coord: lumber, paused: true }
    world.tick()
    expect(siteOf().workers).toHaveLength(0)

    // 暂停后只推进画面：工人沿路往自家走
    step(40)

    const groups = layer.villagerGroups()
    for (const id of workerIds) {
      const index = crew.findIndex((villager) => villager.id === id)
      const group = groups[index]!
      expect(group.visible).toBe(true)
      const home = tileCenter(camp.col, camp.row)
      const distance = Math.hypot(group.position.x - home.x, group.position.z - home.z)
      expect(distance).toBeLessThan(2.5)
    }
  })
})

describe('sceneVillagers 载入', () => {
  it('载入后工人直接站到工位，不从家重走通勤', () => {
    const world = createGameWorld({ frame: GRID_FRAME, startSeconds: 8 * 3600, seed: 1 })
    const camp = placeCamp(world)

    const tiles = world.view().tiles
    const lumber = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('lumber-camp', cell, tiles, world.view().sites) === null,
      )!
    world.input.place = { building: 'lumber-camp', coord: lumber }
    world.tick()
    const jumpTo = (target: number): void => {
      world.input.realSeconds =
        (target - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * world.view().speed)
      world.tick()
    }
    const site = (): ReturnType<typeof world.view>['sites'][number] =>
      world.view().sites.find((entry) => entry.building === 'lumber-camp')!
    jumpTo(site().startedAt! + totalGameSecondsOf('lumber-camp'))

    // 载入：画面层全新建，世界里的人早已到岗
    const loaded = world.view()
    const scene = new Scene()
    const layer = createVillagerLayer({ scene, sceneTint: createSceneTint(), tiles: loaded.tiles })
    layer.setVillagers(loaded.villagers, loaded.villageSpots, loaded.villagersOut, loaded.sites)

    const stand = accessTileOf(lumber, 'lumber-camp', loaded.tiles)
    const spots = [workerSpot(0, stand, 'lumber-camp'), workerSpot(1, stand, 'lumber-camp')]
    const crew = [...loaded.villagers].sort((a, b) => a.id - b.id)
    const groups = layer.villagerGroups()
    const workers = crew.filter((villager) => villager.workplace !== null)
    expect(workers).toHaveLength(2)
    for (const worker of workers) {
      const group = groups[crew.findIndex((villager) => villager.id === worker.id)]!
      const atWork = spots.some(
        (point) => Math.hypot(group.position.x - point.x, group.position.z - point.z) < 0.01,
      )
      expect(atWork).toBe(true)
    }

    // 层同步过一帧之后才出现的人（出生当帧就派工）仍从家门口出门，不瞬移到工地
    const fresh = world.view()
    const scene2 = new Scene()
    const layer2 = createVillagerLayer({
      scene: scene2,
      sceneTint: createSceneTint(),
      tiles: fresh.tiles,
    })
    layer2.setVillagers([], fresh.villageSpots, fresh.villagersOut, fresh.sites)
    const extra = { ...fresh.villagers[0]!, id: 999, workplace: lumber }
    layer2.setVillagers(
      [...fresh.villagers, extra],
      fresh.villageSpots,
      fresh.villagersOut,
      fresh.sites,
    )
    const newcomer = layer2.villagerGroups().at(-1)!
    const home = tileCenter(camp.col, camp.row)
    expect(Math.hypot(newcomer.position.x - home.x, newcomer.position.z - home.z)).toBeLessThan(1.2)
  })
})

describe('sceneVillagers 工作时段', () => {
  it('工人进出看自己那座场的 workNow，不看全村作息', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      startSeconds: 8 * 3600,
      seed: 1,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 100 },
    })
    placeCamp(world)

    const tiles = world.view().tiles
    const warehouseSpot = world
      .view()
      .grid.cells.find(
        (cell) => buildBlock('warehouse', cell, tiles, world.view().sites) === null,
      )!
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
    const groupOf = () => layer.villagerGroups()[crew.findIndex((villager) => villager.id === worker.id)]!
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

describe('sceneVillagers 节庆围欢', () => {
  it('开席沿路走到中心 1~3 圈的空格，不是瞬移；散场（夜里）全部回屋', () => {
    const world = createGameWorld({ frame: GRID_FRAME, seed: 23, startSeconds: 18 * 3600 })
    const camp = placeCamp(world)
    const layer = createVillagerLayer({
      scene: new Scene(),
      sceneTint: createSceneTint(),
      tiles: world.view().tiles,
    })
    const step = (seconds: number): void => {
      const dt = 1 / 60
      for (let t = 0; t < seconds; t += dt) {
        world.input.realSeconds = dt
        world.tick()
        const next = world.view()
        layer.setVillagers(next.villagers, next.villageSpots, next.villagersOut, next.sites)
        layer.advance(dt * next.speed)
      }
    }
    step(2)
    const view = world.view()
    const center = festivalTileOf(camp, view.tiles, view.sites)
    // 合格站位：中心 1~3 圈、能落脚、没建筑的格子
    const standable = (coord: TileCoord): boolean => {
      const distance = hexDistance(center, coord)
      return (
        distance >= 1 &&
        distance <= 3 &&
        isWalkable(view.tiles.get(coord)) &&
        !view.sites.some(
          (site) =>
            sameCoord(site.coord, coord) ||
            (site.annexes?.some((annex) => sameCoord(annex, coord)) ?? false),
        )
      )
    }
    const allStood = (): boolean =>
      layer
        .villagerGroups()
        .every((group) => standable(tileAt(group.position.x, group.position.z)))
    layer.setFestival(center, null)
    step(0.1)
    const midwayStood = allStood()
    step(20)
    const settled = allStood()
    layer.setFestival(null, null)
    step(6)
    return expect({
      // 一格至少走 EDGE_SECONDS：开席那一瞬没人到位
      midwayStood,
      settled,
      // 散场各回各家，夜里不再出来，一个不剩
      homeAfter: layer.villagerGroups().every((group) => !group.visible),
    }).toEqual({
      midwayStood: false,
      settled: true,
      homeAfter: true,
    })
  })

  it('散场：工人沿路走回自己的工作建筑进屋，闲人走回家', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 1,
      startSeconds: 8 * 3600,
      resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 100 },
    })
    const camp = placeCamp(world)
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
    // 推到 17:30：工人还在班上（18:00 才收工），开席后正好跨过收工那刻
    if (world.view().seconds < 17 * 3600 + 30 * 60) jumpTo(17 * 3600 + 30 * 60)

    const layer = createVillagerLayer({
      scene: new Scene(),
      sceneTint: createSceneTint(),
      tiles: world.view().tiles,
    })
    const step = (seconds: number): void => {
      const dt = 1 / 60
      for (let t = 0; t < seconds; t += dt) {
        world.input.realSeconds = dt
        world.tick()
        const next = world.view()
        layer.setVillagers(next.villagers, next.villageSpots, next.villagersOut, next.sites)
        layer.advance(dt * next.speed)
      }
    }
    const view = world.view()
    const crew = [...view.villagers].sort((a, b) => a.id - b.id)
    const workerIndex = crew.findIndex(
      (villager) => villager.workplace !== null && sameCoord(villager.workplace, warehouseSpot),
    )
    const groups = () => layer.villagerGroups()
    const near = (index: number, coord: TileCoord): boolean => {
      const at = tileCenter(coord.col, coord.row)
      const group = groups()[index]!
      return Math.hypot(group.position.x - at.x, group.position.z - at.z) < 2
    }
    // 开席直接拉人：工人也来围欢（18:00 他们正好收工，不被工地状态拉回屋）
    const center = festivalTileOf(camp, view.tiles, view.sites)
    layer.setFestival(center, null)
    step(20)
    const stand = tileAt(groups()[workerIndex]!.position.x, groups()[workerIndex]!.position.z)
    const gathered =
      groups()[workerIndex]!.visible &&
      hexDistance(center, stand) >= 1 &&
      hexDistance(center, stand) <= 3
    layer.setFestival(null, null)
    step(12)
    return expect({
      gathered,
      // 工人回到自己的工作建筑里进屋
      workerAtWork: !groups()[workerIndex]!.visible && near(workerIndex, warehouseSpot),
      // 闲人走回家
      idlesHome: crew
        .map((_, index) => index)
        .filter((index) => index !== workerIndex)
        .every((index) => !groups()[index]!.visible && near(index, camp)),
    }).toEqual({
      gathered: true,
      workerAtWork: true,
      idlesHome: true,
    })
  })
})
