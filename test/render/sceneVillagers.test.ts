import { describe, expect, it } from 'vitest'
import { Scene } from 'three/webgpu'
import { createVillagerLayer } from '@src/game/render/sceneVillagers'
import { createSceneTint } from '@src/game/render/treeMaterial'
import { createGameWorld } from '@src/game/world/gameWorld'
import { buildBlock, totalGameSecondsOf } from '@src/game/core/construction'
import { GAME_SECONDS_PER_REAL_SECOND } from '@src/game/core/balance'
import { isWalkable } from '@src/game/core/hex/reach'
import { neighbors, sameCoord, tileCenter } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'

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
  const open = world.view()
  let camp: { col: number; row: number } | null = null
  let best = 0
  for (const cell of open.grid.cells) {
    if (buildBlock('base-camp', cell, open.tiles, []) !== null) continue
    const free = neighbors(cell.col, cell.row).filter((c) => isWalkable(open.tiles.get(c))).length
    if (free > best) {
      best = free
      camp = cell
    }
  }
  world.input.place = { building: 'base-camp', coord: camp! }
  world.tick()
  world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
  world.tick()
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
    const open = world.view()
    const camp = open.grid.cells
      .filter((cell) => buildBlock('base-camp', cell, open.tiles, []) === null)
      .sort((a, b) => freeAround(b) - freeAround(a))[0]!
    world.input.place = { building: 'base-camp', coord: camp }
    world.tick()
    world.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    world.tick()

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

describe('sceneVillagers 闲逛节奏', () => {
  it('出门不齐步涌出：开局与天亮每批四人先后露面', () => {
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
  })

  it('走停节奏按人错开：白天没有三人同拍起步，每跳长短不一', () => {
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
