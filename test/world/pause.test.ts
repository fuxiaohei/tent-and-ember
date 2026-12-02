import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RESOURCES,
  GAME_SECONDS_PER_REAL_SECOND,
  START_GAME_SECONDS,
} from '@src/game/core/balance'
import { buildBlock, placeBlock, totalGameSecondsOf } from '@src/game/core/construction'
import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { neighbors, type TileCoord } from '@src/game/core/hex/coords'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { isWalkable } from '@src/game/core/hex/reach'
import { createGameWorld, type WorldView } from '@src/game/world/gameWorld'

function makeTown(seed = 77, resources = DEFAULT_RESOURCES) {
  const world = createGameWorld({
    frame: GRID_FRAME,
    seed,
    startSeconds: START_GAME_SECONDS,
    resources,
  })
  const view = (): WorldView => world.view()
  const jumpTo = (target: number): void => {
    world.input.realSeconds =
      (target - view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    world.tick()
  }
  // 营地挑周围空地最多的一格：后面种田的六邻才排得开
  let camp = view().grid.cells[0]!
  let best = -1
  for (const cell of view().grid.cells) {
    if (buildBlock('base-camp', cell, view().tiles, []) !== null) continue
    const free = neighbors(cell.col, cell.row).filter((next) =>
      isWalkable(view().tiles.get(next)),
    ).length
    if (free > best) {
      best = free
      camp = cell
    }
  }
  world.input.place = { building: 'base-camp', coord: camp }
  world.tick()
  jumpTo(START_GAME_SECONDS + totalGameSecondsOf('base-camp'))
  return { world, view, jumpTo, camp }
}

function placeAndFinish(
  town: ReturnType<typeof makeTown>,
  building: 'lumber-camp' | 'plantation',
  spot: TileCoord,
): void {
  const { world, view, jumpTo } = town
  world.input.place = { building, coord: spot }
  world.tick()
  const site = view().sites.find((entry) => entry.building === building)!
  jumpTo(site.startedAt! + totalGameSecondsOf(building))
}

describe('生产建筑暂停', () => {
  it('暂停当场清空工人并停止采集；恢复从闲人补人，阶段与产量都不回补', () => {
    const town = makeTown()
    const { world, view, jumpTo } = town
    const spot = view().grid.cells.find(
      (cell) => buildBlock('lumber-camp', cell, view().tiles, view().sites) === null,
    )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    const lumber = (): WorldView['sites'][number] =>
      view().sites.find((site) => site.building === 'lumber-camp')!
    const startedAt = lumber().startedAt!
    jumpTo(startedAt + totalGameSecondsOf('lumber-camp'))
    expect(lumber().stage).toBe('finished')
    expect(lumber().workers).toHaveLength(2)
    const workerIds = lumber().workers.map((worker) => worker.id)

    // 攒一点场内存量（不到一车）
    jumpTo(view().seconds + 3600)
    const stored = lumber().harvest!.stored
    expect(stored).toBeGreaterThan(0)
    expect(stored).toBeLessThan(10)

    world.input.sitePause = { coord: spot, paused: true }
    world.tick()
    const paused = view()
    const pausedSite = paused.sites.find((site) => site.building === 'lumber-camp')!
    expect(pausedSite).toMatchObject({ paused: true, startedAt, workers: [] })
    for (const id of workerIds) {
      expect(paused.villagers.find((villager) => villager.id === id)!.workplace).toBeNull()
    }
    // 暂停期间：场里不再涨，也不发新车
    jumpTo(paused.seconds + 2 * 3600)
    const idle = view()
    expect(idle.sites.find((site) => site.building === 'lumber-camp')).toMatchObject({
      paused: true,
      workers: [],
    })
    expect(lumber().harvest!.stored).toBeCloseTo(stored)
    expect(lumber().cart).toBeUndefined()

    // 恢复：补回闲人，建筑阶段不变，暂停那两小时没有补成一笔产量
    world.input.sitePause = { coord: spot, paused: false }
    world.tick()
    const resumed = view()
    const resumedSite = resumed.sites.find((site) => site.building === 'lumber-camp')!
    expect(resumedSite).toMatchObject({ paused: false, stage: 'finished', startedAt })
    expect(resumedSite.workers).toHaveLength(2)
    expect(resumedSite.harvest!.stored).toBeCloseTo(stored)
  })

  it('暂停时有在途车：车照常送到仓储并返回，回来后工人才撤离', () => {
    const town = makeTown()
    const { world, view, jumpTo } = town
    const spot = view().grid.cells.find(
      (cell) => buildBlock('lumber-camp', cell, view().tiles, view().sites) === null,
    )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    const lumber = (): WorldView['sites'][number] =>
      view().sites.find((site) => site.building === 'lumber-camp')!
    jumpTo(lumber().startedAt! + totalGameSecondsOf('lumber-camp'))

    // 等第一车出发
    let outbound = false
    for (let step = 0; step < 2 * 24 * 6 && !outbound; step++) {
      jumpTo(view().seconds + 600)
      const trip = lumber().cart
      outbound = trip !== undefined && !trip.returning
    }
    expect(outbound).toBe(true)
    const woodBefore = view().storage.wood

    world.input.sitePause = { coord: spot, paused: true }
    world.tick()
    // 车还在路上：人先留着
    expect(lumber()).toMatchObject({ paused: true })
    expect(lumber().workers).toHaveLength(2)

    // 车到达再回到场里：货进仓储，路上 6 小时的维护费往回扣一点
    jumpTo(view().seconds + 6 * 3600)
    expect(view().storage.wood).toBeGreaterThanOrEqual(woodBefore + 10 - 1)
    // 下一 tick 才清人
    world.tick()
    expect(lumber()).toMatchObject({ paused: true, workers: [] })
    expect(lumber().cart).toBeUndefined()
  })

  it('种植园暂停：田继续长、不采不补种；恢复后补种并继续采', () => {
    const town = makeTown(77, { ...EMPTY_RESOURCES, wood: 200, stone: 40, food: 100 })
    const { world, view, jumpTo } = town
    // 挑一块周围有空地的格子，田格越多越能看出补种
    const spot = view().grid.cells.find(
      (cell) =>
        placeBlock(
          'plantation',
          cell,
          view().tiles,
          view().sites,
          view().storage,
          view().fieldSlots,
        ) === null &&
        neighbors(cell.col, cell.row).filter(
          (next) => isWalkable(view().tiles.get(next)) && !view().sites.some((site) => site.coord.col === next.col && site.coord.row === next.row),
        ).length >= 4,
    )!
    placeAndFinish(town, 'plantation', spot)
    const farm = (): WorldView['sites'][number] =>
      view().sites.find((site) => site.building === 'plantation')!
    expect(farm().stage).toBe('finished')
    const first = view().fields[0]!
    expect(view().fields).toHaveLength(1)

    world.input.sitePause = { coord: spot, paused: true }
    world.tick()
    expect(farm()).toMatchObject({ paused: true })
    const pausedAt = view().seconds

    // 18 小时：第一块熟、不补种；暂停期间不采
    jumpTo(pausedAt + 18 * 3600)
    const ripened = view().fields[0]!
    expect(ripened.stage).toBe('ripe')
    expect(ripened.progress).toBe(1)
    expect(view().fields).toHaveLength(1)
    expect(farm().farm!.stored).toBe(0)

    // 白天再推两小时：成熟田还在，不采
    jumpTo(view().seconds + 2 * 3600)
    expect(farm().farm!.stored).toBe(0)

    world.input.sitePause = { coord: spot, paused: false }
    world.tick()
    // 恢复：把暂停期间攒下的 pendingPlant 补种一格
    expect(view().fields).toHaveLength(2)
    expect(farm().paused).toBe(false)
  })

  it('暂停状态存档保留；旧档没有 paused 字段按未暂停读', () => {
    const town = makeTown()
    const { world, view, jumpTo } = town
    const spot = view().grid.cells.find(
      (cell) => buildBlock('lumber-camp', cell, view().tiles, view().sites) === null,
    )!
    world.input.place = { building: 'lumber-camp', coord: spot }
    world.tick()
    const startedAt = view().sites.find((site) => site.building === 'lumber-camp')!.startedAt!
    jumpTo(startedAt + totalGameSecondsOf('lumber-camp'))
    world.input.sitePause = { coord: spot, paused: true }
    world.tick()

    const save = world.save()
    const restored = createGameWorld({ frame: GRID_FRAME, save })
    expect(
      restored.view().sites.find((site) => site.building === 'lumber-camp')!.paused,
    ).toBe(true)

    // 旧档：去掉新字段，按未暂停读
    const legacy = JSON.parse(JSON.stringify(save)) as {
      sites: { paused?: boolean }[]
    }
    for (const site of legacy.sites) delete site.paused
    const loaded = createGameWorld({ frame: GRID_FRAME, save: legacy as never })
    expect(
      loaded.view().sites.find((site) => site.building === 'lumber-camp')!.paused,
    ).toBe(false)
  })
})
