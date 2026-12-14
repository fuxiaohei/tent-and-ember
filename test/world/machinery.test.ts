import { describe, expect, it } from 'vitest'
import {
  MACHINERY_PRODUCTION_MULTIPLIER,
  START_GAME_SECONDS,
  techSpecOf,
} from '@src/game/core/balance'
import { buildBlock, totalGameSecondsOf, type BuildSite } from '@src/game/core/construction'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { TileCoord } from '@src/game/core/hex/coords'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { campSave } from './fixtures'
import { advanceTo, freeSpot, placeCamp } from './harness'

/** 营地存档改到指定开局时刻，补一座建成的建筑 */
function withFinishedBuilding(
  save: ReturnType<typeof campSave>['save'],
  building: BuildSite['building'],
  workers: readonly { id: number; arriveAt: number }[],
  startSeconds: number,
): { save: typeof save; coord: TileCoord } {
  const probe = createGameWorld({
    save: { ...save, seconds: startSeconds, consumption: { ...save.consumption, lastMealAt: startSeconds } },
  })
  const view = probe.view()
  const coord = view.grid.cells.find(
    (cell) => buildBlock('residence', cell, view.tiles, view.sites) === null,
  )!
  return {
    coord,
    save: {
      ...save,
      seconds: startSeconds,
      consumption: { ...save.consumption, lastMealAt: startSeconds },
      sites: [
        ...save.sites,
        { building, coord, startedAt: 0, workers, paused: false },
      ],
      storage: {
        ...save.storage,
        camp: { ...EMPTY_RESOURCES, wood: 500, stone: 500, food: 500, fish: 500, coin: 600 },
      },
    },
  }
}

/** 采木 1 小时后的场内存量：买没买机械科技各测一次 */
function lumberStoredAfterHour(withMachinery: boolean): number {
  const world = createGameWorld({
    seed: 77,
    startSeconds: START_GAME_SECONDS,
    resources: { ...EMPTY_RESOURCES, wood: 500, stone: 200, food: 500, fish: 200, coin: 600 },
  })
  placeCamp(world)
  if (withMachinery) {
    world.input.buyTech = 'machinery'
    world.tick()
  }
  const spot = freeSpot(world.view(), 'lumber-camp')!
  world.input.place = { building: 'lumber-camp', coord: spot }
  world.tick()
  const site = world.view().sites.find((entry) => entry.building === 'lumber-camp')!
  advanceTo(world, site.startedAt! + totalGameSecondsOf('lumber-camp'))
  const finished = world.view()
  const before = finished.sites.find((entry) => entry.building === 'lumber-camp')!.harvest!
  expect(before.target).not.toBeNull()
  advanceTo(world, finished.seconds + 3600)
  return world.view().sites.find((entry) => entry.building === 'lumber-camp')!.harvest!.stored
}

/** 锯木厂从原料进到进度 2.8 小时：没机械不到 1 块板，有机械刚好出 1 块 */
function sawmillStoredAfter(world: GameWorld, seconds: number): number {
  advanceTo(world, world.view().seconds + seconds)
  return world.view().sites.find((site) => site.building === 'sawmill')!.process!.stored
}

describe('机械科技（世界）', () => {
  it('600 金币真买：差 1 金币拒绝，买下入 owned 并扣光金币', () => {
    const rich = createGameWorld({
      resources: { ...EMPTY_RESOURCES, coin: 600 },
    })
    rich.input.buyTech = 'machinery'
    rich.tick()
    expect({
      owned: rich.view().trade.tech.owned.includes('machinery'),
      coin: rich.view().storage.coin,
    }).toEqual({ owned: true, coin: 0 })

    const poor = createGameWorld({
      resources: { ...EMPTY_RESOURCES, coin: 599 },
    })
    poor.input.buyTech = 'machinery'
    poor.tick()
    expect({
      owned: poor.view().trade.tech.owned.includes('machinery'),
      coin: poor.view().storage.coin,
    }).toEqual({ owned: false, coin: 599 })
  })

  it('买下后采集 +10%（伐木场 1 小时存量是没买的 1.1 倍）', () => {
    const without = lumberStoredAfterHour(false)
    const withMachinery = lumberStoredAfterHour(true)
    expect(without).toBeGreaterThan(0)
    expect(withMachinery / without).toBeCloseTo(MACHINERY_PRODUCTION_MULTIPLIER, 6)
  })

  it('买下后加工 +10%（同样 2.8 小时：锯木厂没机械 0 块、有机械 1 块）', () => {
    const build = (machinery: boolean): GameWorld => {
      const { save } = campSave(3000)
      const base = withFinishedBuilding(
        save,
        'sawmill',
        [
          { id: 1, arriveAt: 0 },
          { id: 2, arriveAt: 0 },
          { id: 3, arriveAt: 0 },
        ],
        START_GAME_SECONDS,
      )
      return createGameWorld({
        save: {
          ...base.save,
          sawmills: [
            {
              coord: base.coord,
              raw: 20,
              stored: 0,
              progress: 0,
              lastAt: START_GAME_SECONDS,
            },
          ],
          tech: machinery ? { owned: ['machinery'], lastTaxAt: 0 } : undefined,
        },
      })
    }
    const without = sawmillStoredAfter(build(false), 2.8 * 3600)
    const withMachinery = sawmillStoredAfter(build(true), 2.8 * 3600)
    expect({ without, withMachinery }).toEqual({ without: 0, withMachinery: 1 })
  })

  it('机械卡在科技表里，花费 600 金币', () => {
    expect(techSpecOf('machinery')?.cost).toEqual([{ kind: 'coin', amount: 600 }])
  })
})
