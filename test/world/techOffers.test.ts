import { describe, expect, it } from 'vitest'
import { gameSecondsOf } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { GameSave } from '@src/game/core/save'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, openCamp, placeCamp } from './harness'

/** 市场 + 商队的世界：科技卡是商队摆的，没商队不摆 */
function caravanWorld() {
  const world = createGameWorld({
    frame: GRID_FRAME,
    seed: 3,
    startSeconds: 0,
    resources: { ...EMPTY_RESOURCES, wood: 600, stone: 600, food: 600, coin: 600 },
  })
  placeCamp(world, openCamp(world.view()))
  world.input.place = { building: 'market', coord: freeSpot(world.view(), 'market')! }
  world.tick()
  return world
}

/** 摆出来的卡（原始名单） */
const offerIds = (save: GameSave): readonly string[] => save.tech?.offer?.ids ?? []

/** 面板上真显示的卡（已买的滤掉） */
const shownIds = (world: ReturnType<typeof caravanWorld>): string[] =>
  world.view().trade.tech.offers.map((card) => card.id)

describe('商队摆科技卡', () => {
  it('本期摆 3 张、买走空着不补，来年从剩下的重抽', () => {
    const world = caravanWorld()
    advanceTo(world, gameSecondsOf(1, 'spring', 2, 12)) // 第一趟商队进场（D2 10:00）
    const first = [...offerIds(world.save())]
    const firstAt = world.save().tech?.offer?.at
    world.input.buyTech = 'tree-planting'
    world.tick()
    const afterBuy = { ids: [...offerIds(world.save())], shown: shownIds(world) }
    advanceTo(world, gameSecondsOf(2, 'spring', 2, 12)) // 第二年的新一趟
    const second = { ids: [...offerIds(world.save())], shown: shownIds(world) }
    return expect({
      firstCount: first.length,
      firstAt,
      afterBuyIdsKept: afterBuy.ids.join() === first.join(),
      afterBuyShown: afterBuy.shown.sort(),
      reRolledAt: world.save().tech?.offer?.at,
      secondIds: [...second.ids].sort(),
      secondShown: second.shown.sort(),
    }).toEqual({
      firstCount: 3,
      firstAt: gameSecondsOf(1, 'spring', 2, 10),
      afterBuyIdsKept: true,
      afterBuyShown: ['corn', 'tax'],
      reRolledAt: gameSecondsOf(2, 'spring', 2, 10),
      secondIds: ['corn', 'tax'],
      secondShown: ['corn', 'tax'],
    })
  })

  it('没商队的空窗不摆卡', () => {
    const world = caravanWorld()
    advanceTo(world, gameSecondsOf(1, 'spring', 1, 12)) // 进场前一天
    return expect({
      trip: world.view().caravan === null,
      offer: offerIds(world.save()).length,
    }).toEqual({ trip: true, offer: 0 })
  })
})
