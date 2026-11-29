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
  it('路程按格数 × 每格游戏秒 / 赶路倍数，至少一格', () => {
    const perEdge = VILLAGER_TILE_GAME_SECONDS / VILLAGER_WORK_WALK_MULTIPLIER
    expect(cartTravelSeconds(3)).toBeCloseTo(perEdge * 3)
    expect(cartTravelSeconds(0)).toBeCloseTo(perEdge)
    expect(cartTravelSeconds(-2)).toBeCloseTo(perEdge)
  })

  it('发车记下三个时刻：到营地 = 出发 + 路程，回到场里再 + 路程', () => {
    const trip = startCartTrip(CAMP, 'wood', CART_LOAD, 1000, 2)
    const travel = cartTravelSeconds(2)
    expect(trip).toMatchObject({
      camp: CAMP,
      kind: 'wood',
      load: CART_LOAD,
      departAt: 1000,
      delivered: false,
    })
    expect(trip.arriveAt).toBeCloseTo(1000 + travel)
    expect(trip.backAt).toBeCloseTo(1000 + travel * 2)
  })

  it('进度：去程 0~1、回程反向，出发前与回到场里都没有位置', () => {
    const trip = startCartTrip(CAMP, 'wood', CART_LOAD, 1000, 2)
    const travel = cartTravelSeconds(2)
    expect(cartProgressAt(trip, 999)).toBeNull()
    expect(cartProgressAt(trip, 1000)).toEqual({ phase: 0, returning: false })
    expect(cartProgressAt(trip, 1000 + travel / 2)).toEqual({ phase: 0.5, returning: false })
    // 到营地那一刻就算回程起点
    expect(cartProgressAt(trip, trip.arriveAt)).toEqual({ phase: 0, returning: true })
    expect(cartProgressAt(trip, trip.arriveAt + travel / 4)?.phase).toBeCloseTo(0.25)
    expect(cartProgressAt(trip, trip.backAt - 1)?.returning).toBe(true)
    expect(cartProgressAt(trip, trip.backAt + 1)).toBeNull()
  })
})
