import { CART_DELIVERY_MAX_EDGES, CART_DEPART_JITTER, CART_LOAD } from '@src/game/core/balance'
import { describe, expect, it } from 'vitest'
import {
  VILLAGER_CART_WALK_MULTIPLIER,
  VILLAGER_TILE_GAME_SECONDS,
} from '@src/game/core/balance'
import {
  cartDepartThreshold,
  cartProgressAt,
  cartQueueOrder,
  cartTravelSeconds,
  pickStockSource,
  pickStoreForCart,
  startCartTrip,
  storeOptionsWithInFlight,
  type StoreOption,
} from '@src/game/core/hex/delivery'
import { EMPTY_RESOURCES, type ResourceKind, type ResourceStock } from '@src/game/core/resources'

const CAMP = { col: 2, row: 3 }
const WAREHOUSE = { col: 6, row: 3 }
const FAR = { col: 9, row: 7 }

describe('生产建筑送车', () => {
  it('路程至少一格；发车记下目的地与三个时刻，可传入路面计时；去程回程等长', () => {
    const perEdge = VILLAGER_TILE_GAME_SECONDS / VILLAGER_CART_WALK_MULTIPLIER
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

    const explicit = startCartTrip(CAMP, WAREHOUSE, 'wood', CART_LOAD, 1000, 2, 500)
    expect({ arrive: explicit.arriveAt, back: explicit.backAt }).toEqual({ arrive: 1500, back: 2000 })
  })

  it('发车随机：门槛在 CART_LOAD..+2 内抽样，同一局同一时刻同序且为原表排列', () => {
    {
      const at = 3600
      const first = cartDepartThreshold(20261113, at, CAMP)
      expect(first).toBeGreaterThanOrEqual(CART_LOAD)
      expect(first).toBeLessThanOrEqual(CART_LOAD + CART_DEPART_JITTER)
      expect(cartDepartThreshold(20261113, at, CAMP)).toBe(first)
      // 不同场 / 不同时刻各自抽，不会全场锁成同一个门槛
      const rolls = new Set<number>()
      for (let i = 0; i < 50; i++) {
        rolls.add(cartDepartThreshold(20261113, at + i, CAMP))
        rolls.add(cartDepartThreshold(20261113, at, { col: CAMP.col + i, row: CAMP.row }))
      }
      expect(rolls.size).toBeGreaterThan(1)
    }
    {
      const items = [1, 2, 3, 4, 5, 6, 7, 8]
      const first = cartQueueOrder(20261113, 3600, items)
      expect(cartQueueOrder(20261113, 3600, items)).toEqual(first)
      expect([...first].sort((a, b) => a - b)).toEqual(items)
    }
  })

  it('空位把在途车的货预留掉：同格空位只让一座场发车，已送达 / 送别处的不占', () => {
    const options: StoreOption[] = [{ coord: WAREHOUSE, capacity: 100, total: 90 }]
    const bound = startCartTrip(CAMP, WAREHOUSE, 'wood', CART_LOAD, 1000, 2)
    // 一辆在途车占住刚空出的 10：别的场挑不到这座仓
    expect(pickStoreForCart(storeOptionsWithInFlight(options, [bound]), CART_LOAD, () => 1)).toBeNull()
    // 已到货（回程中）的货已在仓储账上不再占；送别处的不占这座仓
    const done = { ...bound, delivered: true }
    const elsewhere = startCartTrip(CAMP, FAR, 'wood', CART_LOAD, 1000, 2)
    expect(
      pickStoreForCart(storeOptionsWithInFlight(options, [done, elsewhere]), CART_LOAD, () => 1),
    ).not.toBeNull()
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
      capacity = 600,
    ): StoreOption => ({ coord, total, capacity })

    // 最近的仓库胜出；营地更远
    expect(
      pickStoreForCart([store(CAMP, 0, 400), store(WAREHOUSE, 0), store(FAR, 0)], CART_LOAD, edgesTo)
        ?.coord,
    ).toEqual(WAREHOUSE)

    // 最近的装不下：跳到下一座；一样近时取传入顺序里的前一座
    expect(
      pickStoreForCart(
        [
          store(CAMP, 0, 400),
          store(WAREHOUSE, 600 - CART_LOAD + 1),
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
        [store(CAMP, 400, 400), store(WAREHOUSE, 600), store(FAR, 600)],
        CART_LOAD,
        edgesTo,
      ),
    ).toBeNull()

    {
      const near = { col: 8, row: 8 }
      const far = { col: 9, row: 9 }
      const farEdges = new Map([
        [`${near.col},${near.row}`, CART_DELIVERY_MAX_EDGES],
        [`${far.col},${far.row}`, CART_DELIVERY_MAX_EDGES + 1],
      ])
      const farTo = (coord: { col: number; row: number }): number =>
        farEdges.get(`${coord.col},${coord.row}`) ?? 99
      const farStore = (coord: { col: number; row: number }, total: number): StoreOption => ({
        coord,
        total,
        capacity: 600,
      })
      // 卡在上限的送；多一格的不送，哪怕它是唯一有空位的；近的满了也不改送远的
      expect({
        atLimit: pickStoreForCart([farStore(near, 0)], CART_LOAD, farTo)?.coord,
        beyondLimit: pickStoreForCart([farStore(far, 0)], CART_LOAD, farTo),
        nearFull: pickStoreForCart([farStore(near, 600), farStore(far, 0)], CART_LOAD, farTo),
      }).toEqual({ atLimit: near, beyondLimit: null, nearFull: null })
    }
  })
})

describe('补料来源', () => {
  const at = (col: number, row: number) => ({ col, row })
  const stockOf = (kind: ResourceKind, amount: number): ResourceStock => ({
    ...EMPTY_RESOURCES,
    [kind]: amount,
  })

  it('补料来源：只取拿得出一车且最近的仓储，同距按 row / col 挑', () => {
    {
      // 最近的只有 10（= 一车）：搬不动，退而找远一点的
      const stores = [
        { coord: at(2, 1), stock: stockOf('wood', 10) },
        { coord: at(3, 1), stock: stockOf('wood', 20) },
      ]
      expect(pickStockSource(at(1, 1), stores, 'wood', 10)).toEqual(at(3, 1))
      // 最近的有 11：就搬它
      expect(pickStockSource(at(1, 1), [{ coord: at(2, 1), stock: stockOf('wood', 11) }], 'wood', 10)).toEqual(at(2, 1))
      // 所有仓储都拿不出一车：等
      expect(
        pickStockSource(at(1, 1), stores.map((store) => ({ coord: store.coord, stock: stockOf('wood', 10) })), 'wood', 10),
      ).toBeNull()
      expect(pickStockSource(at(1, 1), [], 'wood', 10)).toBeNull()
      // 太远的不取：卡上限的取，多一格的不当补料来源
      const edge = at(1 + CART_DELIVERY_MAX_EDGES, 1)
      const beyond = at(1 + CART_DELIVERY_MAX_EDGES + 1, 1)
      expect(
        pickStockSource(at(1, 1), [{ coord: edge, stock: stockOf('wood', 100) }], 'wood', 10),
      ).toEqual(edge)
      expect(
        pickStockSource(at(1, 1), [{ coord: beyond, stock: stockOf('wood', 100) }], 'wood', 10),
      ).toBeNull()
    }
    {
      const stores = [
        { coord: at(2, 1), stock: stockOf('wood', 20) },
        { coord: at(0, 1), stock: { ...stockOf('wood', 20), fish: 20 } },
      ]
      expect(pickStockSource(at(1, 1), stores, 'wood', 10)).toEqual(at(0, 1))
      // 只有第二座有鱼：挑它
      expect(pickStockSource(at(1, 1), stores, 'fish', 10)).toEqual(at(0, 1))
    }
  })

})
