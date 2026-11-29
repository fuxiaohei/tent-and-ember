import { CART_LOAD } from '@src/game/core/balance'
import { describe, expect, it } from 'vitest'
import {
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import {
  cartProgressAt,
  cartTravelSeconds,
  pickStoreForCart,
  startCartTrip,
  type StoreOption,
} from '@src/game/core/hex/delivery'

const CAMP = { col: 2, row: 3 }
const WAREHOUSE = { col: 6, row: 3 }
const FAR = { col: 9, row: 7 }

describe('生产建筑送车', () => {
  it('路程至少一格；发车把目的地与三个时刻记下来，去程回程等长', () => {
    const perEdge = VILLAGER_TILE_GAME_SECONDS / VILLAGER_WORK_WALK_MULTIPLIER
    expect(cartTravelSeconds(3)).toBeCloseTo(perEdge * 3)
    expect(cartTravelSeconds(0)).toBeCloseTo(perEdge)
    expect(cartTravelSeconds(-2)).toBeCloseTo(perEdge)

    // 发车：记下目的地与三个时刻，没记成已送达
    const trip = startCartTrip(CAMP, WAREHOUSE, 'wood', CART_LOAD, 1000, 2)
    expect(trip).toMatchObject({
      camp: CAMP,
      dest: WAREHOUSE,
      kind: 'wood',
      load: CART_LOAD,
      departAt: 1000,
      delivered: false,
    })
    expect(trip.arriveAt).toBeGreaterThan(trip.departAt)
    expect(trip.backAt - trip.arriveAt).toBeCloseTo(trip.arriveAt - trip.departAt)

    // 进度：去程 0~1、回程反向，出发前与回到场里都没有位置
    const progressTrip = startCartTrip(CAMP, WAREHOUSE, 'wood', CART_LOAD, 1000, 2)
    const progressTravel = cartTravelSeconds(2)
    expect(cartProgressAt(progressTrip, 999)).toBeNull()
    expect(cartProgressAt(progressTrip, 1000)).toEqual({ phase: 0, returning: false })
    expect(cartProgressAt(progressTrip, 1000 + progressTravel / 2)).toEqual({
      phase: 0.5,
      returning: false,
    })
    // 到仓储那一刻就算回程起点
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

  it('挑仓储：最近的且还装得下一车；一样近按传入顺序，全满不发车', () => {
    const edges = new Map([
      [`${CAMP.col},${CAMP.row}`, 6],
      [`${WAREHOUSE.col},${WAREHOUSE.row}`, 2],
      [`${FAR.col},${FAR.row}`, 2],
    ])
    const edgesTo = (coord: { col: number; row: number }): number =>
      edges.get(`${coord.col},${coord.row}`) ?? 99
    const store = (
      coord: { col: number; row: number },
      total: number,
      capacity = 3000,
    ): StoreOption => ({ coord, total, capacity })

    // 最近的仓库胜出；营地更远
    expect(
      pickStoreForCart([store(CAMP, 0, 2000), store(WAREHOUSE, 0), store(FAR, 0)], CART_LOAD, edgesTo)
        ?.coord,
    ).toEqual(WAREHOUSE)

    // 最近的装不下：跳到下一座；一样近时取传入顺序里的前一座
    expect(
      pickStoreForCart(
        [
          store(CAMP, 0, 2000),
          store(WAREHOUSE, 3000 - CART_LOAD + 1),
          store(FAR, 0),
        ],
        CART_LOAD,
        edgesTo,
      )?.coord,
    ).toEqual(FAR)
    expect(
      pickStoreForCart(
        [store(WAREHOUSE, 0), store(FAR, 0)],
        CART_LOAD,
        edgesTo,
      )?.coord,
    ).toEqual(WAREHOUSE)

    // 都满了：不发车
    expect(
      pickStoreForCart(
        [store(CAMP, 2000, 2000), store(WAREHOUSE, 3000), store(FAR, 3000)],
        CART_LOAD,
        edgesTo,
      ),
    ).toBeNull()
  })
})
