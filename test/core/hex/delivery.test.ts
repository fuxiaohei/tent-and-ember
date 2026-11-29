import { CART_LOAD } from '@src/game/core/balance'
import { describe, expect, it } from 'vitest'
import {
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import {
  cartProgressAt,
  cartTravelSeconds,
  startCartTrip,
} from '@src/game/core/hex/delivery'

const CAMP = { col: 2, row: 3 }

describe('伐木场送车', () => {
  it('路程至少一格；发车三个时刻去程回程等长', () => {
    const perEdge = VILLAGER_TILE_GAME_SECONDS / VILLAGER_WORK_WALK_MULTIPLIER
    expect(cartTravelSeconds(3)).toBeCloseTo(perEdge * 3)
    expect(cartTravelSeconds(0)).toBeCloseTo(perEdge)
    expect(cartTravelSeconds(-2)).toBeCloseTo(perEdge)

    // 发车：记下三个时刻，去程与回程一样长，没记成已送达
    const trip = startCartTrip(CAMP, 'wood', CART_LOAD, 1000, 2)
    expect(trip).toMatchObject({
      camp: CAMP,
      kind: 'wood',
      load: CART_LOAD,
      departAt: 1000,
      delivered: false,
    })
    expect(trip.arriveAt).toBeGreaterThan(trip.departAt)
    expect(trip.backAt - trip.arriveAt).toBeCloseTo(trip.arriveAt - trip.departAt)

    // 进度：去程 0~1、回程反向，出发前与回到场里都没有位置
    const progressTrip = startCartTrip(CAMP, 'wood', CART_LOAD, 1000, 2)
    const progressTravel = cartTravelSeconds(2)
    expect(cartProgressAt(progressTrip, 999)).toBeNull()
    expect(cartProgressAt(progressTrip, 1000)).toEqual({ phase: 0, returning: false })
    expect(cartProgressAt(progressTrip, 1000 + progressTravel / 2)).toEqual({
      phase: 0.5,
      returning: false,
    })
    // 到营地那一刻就算回程起点
    expect(cartProgressAt(progressTrip, progressTrip.arriveAt)).toEqual({
      phase: 0,
      returning: true,
    })
    expect(cartProgressAt(progressTrip, progressTrip.arriveAt + progressTravel / 4)?.phase).toBeCloseTo(
      0.25,
    )
    expect(cartProgressAt(progressTrip, progressTrip.backAt - 1)?.returning).toBe(true)
    expect(cartProgressAt(progressTrip, progressTrip.backAt + 1)).toBeNull()
  })
})
