import { describe, expect, it } from 'vitest'
import {
  DAILY_OUTPUT,
  ORDER_DAYS_MAX,
  ORDER_DAYS_MIN,
  ORDER_PRICE_RATE,
  ORDER_ITEM_MAX,
  ORDER_ITEM_MIN,
  TRADE_OFFER_COUNT,
  TRADE_SPECS,
} from '@src/game/core/balance'
import type { BuildSite, PlaceableBuilding } from '@src/game/core/construction'
import {
  buyOfferOf,
  orderPoolOf,
  tradableLotsOf,
  tradeOfferOf,
  tradeOrdersOf,
  tradePoolOf,
  type TradeOffer,
} from '@src/game/core/trade'
import {
  BASIC_RESOURCE_KINDS,
  EMPTY_RESOURCES,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'

describe('商队卖单', () => {
  it('卖单生成：价在带内、原料行的价低于一步的量；同种子同年稳定，池大才 6 选 n、落选的换年份换人', () => {
    const offer = tradeOfferOf(TRADE_SPECS, 4242, 1)
    expect({
      pickSix:
        offer.length === TRADE_OFFER_COUNT &&
        offer.every((row) => TRADE_SPECS.some((spec) => spec.kind === row.kind)),
      inBand: offer.every((row) => {
        const band = TRADE_SPECS.find((spec) => spec.kind === row.kind)!.band
        return Number.isInteger(row.price) && row.price >= band[0] && row.price <= band[1]
      }),
      // 换完仓只会更空：原料 / 板 / 熏鱼的价比一步的量小；砖 / 工具 1.6× 原料价，准许价过步长
      rawUnderLot: offer
        .filter((row) => row.kind !== 'brick' && row.kind !== 'tools')
        .every((row) => row.price < row.lot),
      lotsRight: offer.every((row) =>
        TRADE_SPECS.some((spec) => spec.kind === row.kind && spec.lot === row.lot),
      ),
    }).toEqual({
      pickSix: true,
      inBand: true,
      rawUnderLot: true,
      lotsRight: true,
    })

    {
      const first = JSON.stringify(tradeOfferOf(TRADE_SPECS, 4242, 1))
      const years = [1, 2, 3, 4, 5, 6].map((year) =>
        JSON.stringify(tradeOfferOf(TRADE_SPECS, 4242, year)),
      )
      expect({
        stable: first === JSON.stringify(tradeOfferOf(TRADE_SPECS, 4242, 1)),
        distinct: new Set(years).size > 1,
      }).toEqual({ stable: true, distinct: true })
    }
  })

  it('商队卖单：卖池按纪元分档并保持定价，整步按库存凑，priceRate 向上取整且 1 不改价', () => {
    const kindsOf = (age: number): string[] => tradePoolOf(age).map((spec) => spec.kind)
    const base = kindsOf(2)
    const newKinds = ['clay', 'brick', 'metal', 'tools'] as const
    const age4Kinds = ['wool', 'cloth'] as const
    expect({
      age1: kindsOf(1),
      age2: base,
      age3: [...kindsOf(3)].sort(),
      age4: [...kindsOf(4)].sort(),
      age3NoWool: kindsOf(3).includes('wool'),
    }).toEqual({
      age1: ['wood', 'stone', 'food', 'fish', 'plank', 'smoked-fish'],
      age2: ['wood', 'stone', 'food', 'fish', 'plank', 'smoked-fish'],
      age3: [...base, ...newKinds].sort(),
      age4: [...base, ...newKinds, ...age4Kinds].sort(),
      age3NoWool: false,
    })

    const unit = (kind: ResourceKind): number => {
      const { lot, band } = TRADE_SPECS.find((spec) => spec.kind === kind)!
      return (band[0] + band[1]) / 2 / lot
    }
    const near = (value: number, target: number): boolean => Math.abs(value - target) <= 0.1
    const brickCost = 2 * unit('wood') + 2 * unit('clay')
    const toolsCost = 2 * unit('wood') + 2 * unit('metal')
    const clothCost = 4 * unit('wool')
    expect({
      clay: near(unit('clay') / unit('stone'), 1.2),
      metal: near(unit('metal') / unit('stone'), 1.2),
      wool: near(unit('wool') / unit('stone'), 1.2),
      brick: near(unit('brick') / brickCost, 1.6),
      tools: near(unit('tools') / toolsCost, 1.6),
      cloth: near(unit('cloth') / clothCost, 1.6),
    }).toEqual({ clay: true, metal: true, wool: true, brick: true, tools: true, cloth: true })
    const offer: readonly TradeOffer[] = [{ kind: 'wood', lot: 20, price: 3 }]
    const stock: ResourceStock = { ...EMPTY_RESOURCES, wood: 45 }
    expect(tradableLotsOf(offer, stock)).toEqual([2])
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
      kiln: orderPoolOf(TRADE_SPECS, [finished('brick-kiln')], EMPTY_RESOURCES, 100000),
      forge: orderPoolOf(TRADE_SPECS, [finished('workshop')], EMPTY_RESOURCES, 100000),
      ranch: orderPoolOf(TRADE_SPECS, [finished('ranch')], EMPTY_RESOURCES, 100000),
      loom: orderPoolOf(TRADE_SPECS, [finished('loom')], EMPTY_RESOURCES, 100000),
    }).toEqual({ bare: [], stocked: ['fish'], built: ['plank'], kiln: ['brick'], forge: ['tools'], ranch: ['wool'], loom: ['cloth'] })
  })

  it('商队订单：2~3 项整步组合单且可复现，池不足两种不成单，一口价恒低于买入交单本钱', () => {
    {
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
        sizeOk: items.length >= ORDER_ITEM_MIN && items.length <= ORDER_ITEM_MAX,
        distinct: new Set(items.map((item) => item.kind)).size,
        stable: JSON.stringify(orders) === JSON.stringify(tradeOrdersOf(pool, TRADE_SPECS, 4242, 1)),
        bandsOk,
        coinsOk,
      }).toEqual({
        count: 1,
        sizeOk: true,
        distinct: items.length,
        stable: true,
        bandsOk: true,
        coinsOk: true,
      })
    }
    {
      expect({
        one: tradeOrdersOf(['wood'], TRADE_SPECS, 4242, 1).length,
        empty: tradeOrdersOf([], TRADE_SPECS, 4242, 1).length,
      }).toEqual({ one: 0, empty: 0 })
    }
    {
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
    }
  })

})
