import { describe, expect, it } from 'vitest'
import {
  CROP_GROW_GAME_SECONDS,
  DAYS_PER_SEASON,
  DAY_GAME_SECONDS,
  START_GAME_SECONDS,
} from '@src/game/core/balance'
import type { FarmField } from '@src/game/core/farm'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { campSave } from './fixtures'
import { advanceTo, freeSpot, placeCamp } from './harness'

/** 营地存档补一座建成的种植园：六格熟田，白天采摌、夜里只吃粮，日夜落差最明显 */
function farmTown(startSeconds: number): GameWorld {
  const { save } = campSave(startSeconds)
  const probe = createGameWorld({ save })
  const coord = freeSpot(probe.view(), 'plantation')!
  const ripeField = (index: number): FarmField => ({
    coord: { col: coord.col + index, row: coord.row },
    home: coord,
    crop: 'berry',
    plantedAt: 0,
    yield: 60,
    grownSeconds: CROP_GROW_GAME_SECONDS,
    ripenedAt: 1,
    harvestedAt: null,
    collected: 0,
  })
  return createGameWorld({
    save: {
      ...save,
      sites: [
        ...save.sites,
        {
          building: 'plantation',
          coord,
          startedAt: 0,
          workers: [
            { id: 1, arriveAt: 0 },
            { id: 2, arriveAt: 0 },
          ],
          paused: false,
        },
      ],
      plantations: [
        {
          coord,
          order: [],
          fields: [0, 1, 2, 3, 4, 5].map(ripeField),
          nextIndex: 0,
          plantSeq: 6,
          crop: 'berry',
          stored: 0,
          pendingPlant: false,
          harvest: null,
          lastAt: 0,
        },
      ],
    },
  })
}

describe('资源栏趋势（世界）', () => {
  it('白天采摘食物向上、夜里停采只吃粮就向下；维护拉不动木石持平，4 人没税收', () => {
    const world = farmTown(3000)

    advanceTo(world, 12 * 3600)
    const noon = world.view()
    expect({
      food: noon.resourceTrends.food,
      wood: noon.resourceTrends.wood,
      stone: noon.resourceTrends.stone,
      coin: noon.resourceTrends.coin,
    }).toEqual({ food: 'up', wood: 'flat', stone: 'flat', coin: 'flat' })

    advanceTo(world, 22 * 3600)
    expect(world.view().resourceTrends.food).toBe('down')
  })

  it('翻向错开整点：18:20 还是白天的向上，18:40 才翻成夜里的向下', () => {
    const world = farmTown(3000)
    advanceTo(world, 18 * 3600 + 20 * 60)
    expect(world.view().resourceTrends.food).toBe('up')
    advanceTo(world, 18 * 3600 + 40 * 60)
    expect(world.view().resourceTrends.food).toBe('down')
  })

  it('冬天烧柴把木头拉向下', () => {
    const winter = 3 * DAYS_PER_SEASON * DAY_GAME_SECONDS
    const world = createGameWorld({ seed: 77, startSeconds: winter + START_GAME_SECONDS })
    placeCamp(world)
    advanceTo(world, world.view().seconds + 3600)
    expect(world.view().resourceTrends.wood).toBe('down')
  })
})
