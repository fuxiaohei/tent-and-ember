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
  type OrderSaleLine,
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
    }).toEqual({ bare: [], stocked: ['fish'], built: ['plank'] })
  })

  it('两张组合单：每张两种货、量是整步且在日产 × 8~15 天的带内；同种子同池同结果', () => {
    const pool: readonly ResourceKind[] = ['wood', 'stone', 'food', 'fish']
    const orders = tradeOrdersOf(pool, TRADE_SPECS, 4242, 1)
    const items = orders.flatMap((order) => order.items)
    const bandsOk = items.every((item) => {
      const spec = TRADE_SPECS.find((entry) => entry.kind === item.kind)!
      const daily = DAILY_OUTPUT[item.kind]
      return (
        item.units % spec.lot === 0 &&
        item.units >= Math.round((daily * ORDER_DAYS_MIN) / spec.lot) * spec.lot &&
        item.units <= Math.round((daily * ORDER_DAYS_MAX) / spec.lot) * spec.lot
      )
    })
    const coinsOk = orders.every((order) => {
      const sum = order.items.reduce((total, item) => {
        const spec = TRADE_SPECS.find((entry) => entry.kind === item.kind)!
        return total + (item.units / spec.lot) * spec.band[1] * ORDER_PRICE_RATE
      }, 0)
      return order.coins === Math.round(sum)
    })
    expect({
      count: orders.length,
      sizes: orders.map((order) => order.items.length),
      distinct: new Set(items.map((item) => item.kind)).size,
      stable: JSON.stringify(orders) === JSON.stringify(tradeOrdersOf(pool, TRADE_SPECS, 4242, 1)),
      bandsOk,
      coinsOk,
    }).toEqual({
      count: 2,
      sizes: [2, 2],
      distinct: 4,
      stable: true,
      bandsOk: true,
      coinsOk: true,
    })
  })

  it('池不足两种不成单', () => {
    expect({
      three: tradeOrdersOf(['wood', 'stone', 'food'], TRADE_SPECS, 4242, 1).length,
      one: tradeOrdersOf(['wood'], TRADE_SPECS, 4242, 1).length,
      empty: tradeOrdersOf([], TRADE_SPECS, 4242, 1).length,
    }).toEqual({ three: 1, one: 0, empty: 0 })
  })

  it('给足整组才交割：篮内按一口价、超出与篮外按当次价；给不足 / 没单全按当次价', () => {
    const order: TradeOrder = {
      items: [
        { kind: 'wood', units: 60 },
        { kind: 'food', units: 40 },
      ],
      coins: 50,
    }
    const wood: OrderSaleLine = { kind: 'wood', lots: 3, lot: 20, price: 3 }
    const food: OrderSaleLine = { kind: 'food', lots: 2, lot: 20, price: 2 }
    expect({
      full: orderSaleOf(order, [wood, food]),
      over: orderSaleOf(order, [
        { ...wood, lots: 5 },
        food,
        { kind: 'fish', lots: 1, lot: 20, price: 4 },
      ]),
      under: orderSaleOf(order, [{ ...wood, lots: 2 }, food]),
      missing: orderSaleOf(order, [wood]),
      none: orderSaleOf(null, [wood, food]),
    }).toEqual({
      full: { coins: 50, filled: true },
      over: { coins: 60, filled: true },
      under: { coins: 10, filled: false },
      missing: { coins: 9, filled: false },
      none: { coins: 13, filled: false },
    })
  })

  it('一口价恒低于买来交单的本钱（买来交单不赚）', () => {
    const buy = buyOfferOf(TRADE_SPECS)
    const orders = tradeOrdersOf(['wood', 'stone', 'food', 'fish'], TRADE_SPECS, 4242, 1)
    expect(
      orders.every((order) => {
        const cost = order.items.reduce((sum, item) => {
          const row = buy.find((entry) => entry.kind === item.kind)!
          return sum + (item.units / row.lot) * row.price
        }, 0)
        return order.coins < cost
      }),
    ).toBe(true)
  })
})
