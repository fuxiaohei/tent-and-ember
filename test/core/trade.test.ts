import { describe, expect, it } from 'vitest'
import {
  DAILY_OUTPUT,
  ORDER_DAYS_MAX,
  ORDER_DAYS_MIN,
  ORDER_PRICE_RATE,
  TRADE_OFFER_COUNT,
  TRADE_SPECS,
  type TradeSpec,
} from '@src/game/core/balance'
import type { BuildSite, PlaceableBuilding } from '@src/game/core/construction'
import {
  buyOfferOf,
  orderPoolOf,
  orderSaleOf,
  tradableLotsOf,
  tradeOfferOf,
  tradeOrdersOf,
  type TradeOffer,
  type TradeOrder,
} from '@src/game/core/trade'
import {
  BASIC_RESOURCE_KINDS,
  EMPTY_RESOURCES,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'

describe('商队卖单', () => {
  it('池子六种时每次全开：价落在带内、步长对、价永远比一步的量小', () => {
    const offer = tradeOfferOf(TRADE_SPECS, 4242, 1)
    expect({
      kinds: offer.map((row) => row.kind),
      inBand: offer.every((row) => {
        const band = TRADE_SPECS.find((spec) => spec.kind === row.kind)!.band
        return (
          Number.isInteger(row.price) &&
          row.price >= band[0] &&
          row.price <= band[1] &&
          row.price < row.lot
        )
      }),
      lotsRight: offer.every((row) =>
        TRADE_SPECS.some((spec) => spec.kind === row.kind && spec.lot === row.lot),
      ),
    }).toEqual({
      kinds: TRADE_SPECS.map((spec) => spec.kind),
      inBand: true,
      lotsRight: true,
    })
  })

  it('清单与价按「种子 + 年份」摇：同一年同一份，年年可以不同', () => {
    const first = JSON.stringify(tradeOfferOf(TRADE_SPECS, 4242, 1))
    const years = [1, 2, 3, 4, 5, 6].map((year) =>
      JSON.stringify(tradeOfferOf(TRADE_SPECS, 4242, year)),
    )
    expect({
      stable: first === JSON.stringify(tradeOfferOf(TRADE_SPECS, 4242, 1)),
      distinct: new Set(years).size > 1,
    }).toEqual({ stable: true, distinct: true })
  })

  it('池子大了才真抽 6 选 n：一年一样、落下的那一种年年可以不同', () => {
    // 七种规格（多一种假 coin）：每次只开 6 种，落选的换年份可以换人
    const pool: readonly TradeSpec[] = [...TRADE_SPECS, { kind: 'coin', lot: 5, band: [1, 2] }]
    const pick = (year: number): string[] =>
      tradeOfferOf(pool, 4242, year)
        .map((row) => row.kind)
        .sort()
    const once = pick(1).join()
    expect({
      count: pick(1).length,
      stable: once === pick(1).join(),
      distinct: new Set([1, 2, 3, 4, 5, 6].map((year) => pick(year).join())).size > 1,
    }).toEqual({ count: TRADE_OFFER_COUNT, stable: true, distinct: true })
  })

  it('可卖整步按库存凑：余数不算', () => {
    const offer: readonly TradeOffer[] = [{ kind: 'wood', lot: 20, price: 3 }]
    const stock: ResourceStock = { ...EMPTY_RESOURCES, wood: 45 }
    expect(tradableLotsOf(offer, stock)).toEqual([2])
  })

  it('priceRate 把价乘完向上取整；缺省与传 1 都不动价', () => {
    const plain = tradeOfferOf(TRADE_SPECS, 4242, 1)
    const fair = tradeOfferOf(TRADE_SPECS, 4242, 1, 1.5)
    expect({
      sameLots: fair.every((row, index) => row.lot === plain[index]!.lot),
      bumped: fair.every((row, index) => row.price === Math.ceil(plain[index]!.price * 1.5)),
      defaultUnchanged: tradeOfferOf(TRADE_SPECS, 4242, 1, 1).map((row) => row.price),
    }).toEqual({
      sameLots: true,
      bumped: true,
      defaultUnchanged: plain.map((row) => row.price),
    })
  })
})

describe('商队买入', () => {
  it('买入四种基本货：步长与卖单同，价恒高于卖价上限（买来转卖不赚）', () => {
    const buy = buyOfferOf(TRADE_SPECS)
    expect({
      kinds: buy.map((row) => row.kind),
      honest: buy.every((row) => {
        const spec = TRADE_SPECS.find((item) => item.kind === row.kind)!
        return row.lot === spec.lot && row.price > spec.band[1]
      }),
    }).toEqual({ kinds: [...BASIC_RESOURCE_KINDS], honest: true })
  })
})

describe('商队订单', () => {
  /** 建成很久的一座工地 */
  const finished = (building: PlaceableBuilding): BuildSite => ({
    building,
    coord: { col: 0, row: 0 },
    startedAt: 0,
    workers: [],
    paused: false,
  })

  it('死单不进池：产得出（有建成产线）或仓里有货的才收', () => {
    const stock: ResourceStock = { ...EMPTY_RESOURCES, fish: 5 }
    expect({
      bare: orderPoolOf(TRADE_SPECS, [], EMPTY_RESOURCES, 100000),
      stocked: orderPoolOf(TRADE_SPECS, [], stock, 100000),
      built: orderPoolOf(TRADE_SPECS, [finished('sawmill')], EMPTY_RESOURCES, 100000),
    }).toEqual({
      bare: [],
      stocked: ['fish'],
      built: ['plank'],
    })
  })

  it('两张不同种，量在日产 × 8~15 天折步的带内；同种子同池同结果', () => {
    const pool: readonly ResourceKind[] = ['wood', 'stone', 'food', 'fish']
    const orders = tradeOrdersOf(pool, TRADE_SPECS, 4242, 1)
    const bands = orders.map((order) => {
      const spec = TRADE_SPECS.find((item) => item.kind === order.kind)!
      const daily = DAILY_OUTPUT[order.kind]
      return {
        kind: order.kind,
        inBand:
          order.steps >= Math.round((daily * ORDER_DAYS_MIN) / spec.lot) &&
          order.steps <= Math.round((daily * ORDER_DAYS_MAX) / spec.lot),
        priceRight: order.price === spec.band[1] * ORDER_PRICE_RATE,
      }
    })
    expect({
      count: orders.length,
      distinct: new Set(orders.map((order) => order.kind)).size,
      stable: JSON.stringify(orders) === JSON.stringify(tradeOrdersOf(pool, TRADE_SPECS, 4242, 1)),
      bands,
    }).toEqual({
      count: 2,
      distinct: 2,
      stable: true,
      bands: bands.map((band) => ({ ...band, inBand: true, priceRight: true })),
    })
  })

  it('前 N 步按订单价、超出按当次价（再高的价也不叠）；交满标一次，已交满再卖回原价', () => {
    const order: TradeOrder = { kind: 'wood', steps: 10, price: 8 }
    expect({
      crossing: orderSaleOf(order, 6, 6, 3),
      fresh: orderSaleOf(order, 0, 2, 3),
      over: orderSaleOf(order, 8, 5, 12),
      afterFull: orderSaleOf(order, 10, 2, 3),
      none: orderSaleOf(null, 0, 2, 3),
    }).toEqual({
      crossing: { coins: 4 * 8 + 2 * 3, delivered: 10, filled: true },
      fresh: { coins: 2 * 8, delivered: 2, filled: false },
      over: { coins: 2 * 8 + 3 * 12, delivered: 10, filled: true },
      afterFull: { coins: 2 * 3, delivered: 10, filled: false },
      none: { coins: 2 * 3, delivered: 0, filled: false },
    })
  })

  it('订单价恒低于同种买入价（买来交单不赚）', () => {
    const buy = buyOfferOf(TRADE_SPECS)
    const orders = tradeOrdersOf(['wood', 'stone', 'food', 'fish'], TRADE_SPECS, 4242, 1)
    expect(
      orders.every(
        (order) => order.price < buy.find((row) => row.kind === order.kind)!.price,
      ),
    ).toBe(true)
  })
})
