import { describe, expect, it } from 'vitest'
import { COIN_TREND_DEADBAND, DEFAULT_RESOURCES, TREND_RATE_DEADBAND } from '@src/game/core/balance'
import {
  addStock,
  canAfford,
  formatResource,
  resourceCardRowsOf,
  resourceRowsOf,
  resourceStockOf,
  spendResources,
  storageTotal,
  storeResource,
  EMPTY_RESOURCES,
  RESOURCE_KINDS,
  trendFromRate,
  type ResourceCost,
} from '@src/game/core/resources'

describe('资源', () => {
  it('不传参数就回落到默认表；resource 参数每项全设，非法值回落', () => {
    expect(resourceStockOf(null)).toEqual(DEFAULT_RESOURCES)

    // resource 参数把每项都设成它（键集就是资源种类，不随种类增减改这里），0 是合法值
    expect(resourceStockOf('1000')).toEqual(
      Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, 1000])),
    )
    expect(resourceStockOf('0')).toEqual(EMPTY_RESOURCES)

    // 非法参数回落默认表
    for (const raw of ['', '-5', '1.5', 'abc', ' 1000', '99999999999999999999']) {
      expect(resourceStockOf(raw)).toEqual(DEFAULT_RESOURCES)
    }
  })

  it('资源卡分档：AGE I / II 都是两行，AGE III 黏土与砖挤进第二行、金属工具金币走第三行', () => {
    expect({
      age1: resourceRowsOf(1),
      age2: resourceRowsOf(2),
      age3: resourceRowsOf(3),
    }).toEqual({
      age1: [
        ['wood', 'stone', 'food', 'fish'],
        ['plank', 'smoked-fish', 'coin'],
      ],
      age2: [
        ['wood', 'stone', 'food', 'fish'],
        ['plank', 'smoked-fish', 'coin'],
      ],
      age3: [
        ['wood', 'stone', 'food', 'fish'],
        ['plank', 'smoked-fish', 'clay', 'brick'],
        ['metal', 'tools', 'coin'],
      ],
    })
  })

  it('资源卡左右分栏：金币不进资源行，AGE I/II 一行 3 个，AGE III 金属 / 工具走折叠行', () => {
    expect(resourceCardRowsOf(2)).toEqual({
      rows: [
        ['wood', 'stone', 'food'],
        ['fish', 'plank', 'smoked-fish'],
      ],
      extra: [],
    })
    expect(resourceCardRowsOf(3)).toEqual({
      rows: [
        ['wood', 'stone', 'food', 'fish'],
        ['plank', 'smoked-fish', 'clay', 'brick'],
      ],
      extra: ['metal', 'tools'],
    })
  })

  it('建造费用够不够；扣费按传入顺序跨仓储扣，不够时输入不动', () => {
    const cost: readonly ResourceCost[] = [
      { kind: 'wood', amount: 80 },
      { kind: 'stone', amount: 20 },
    ]
    const rich = { ...EMPTY_RESOURCES, wood: 80, stone: 20 }
    expect(canAfford(rich, cost)).toBe(true)
    expect(canAfford({ ...rich, stone: 19 }, cost)).toBe(false)
    expect(canAfford({ ...rich, wood: 79 }, cost)).toBe(false)
    expect(canAfford(EMPTY_RESOURCES, [])).toBe(true)

    // 先扣营地那份，缺的再从仓库补：营地 30 木全扣，仓库再扣 50 木 + 20 石
    const camp = { ...EMPTY_RESOURCES, wood: 30 }
    const warehouse = { ...EMPTY_RESOURCES, wood: 100, stone: 25 }
    const paid = spendResources([camp, warehouse], cost)!
    expect(paid[0]).toEqual(EMPTY_RESOURCES)
    expect(paid[1]).toEqual({ ...EMPTY_RESOURCES, wood: 50, stone: 5 })

    // 合计不够：交回 null，两份库存都不动
    expect(spendResources([camp, { ...warehouse, wood: 49 }], cost)).toBeNull()
    expect(camp).toEqual({ ...EMPTY_RESOURCES, wood: 30 })
    expect(warehouse).toEqual({ ...EMPTY_RESOURCES, wood: 100, stone: 25 })
  })

  it('仓储：新三种计入存量与合计，金币不占容量，放入撞上限只收剩余量并交回实收', () => {
    const held = { ...EMPTY_RESOURCES, wood: 100, food: 100, plank: 5, 'smoked-fish': 3, coin: 2 }
    expect(storageTotal(held)).toBe(208)
    expect(storageTotal({ ...EMPTY_RESOURCES, coin: 100 })).toBe(0)
    expect(storageTotal({ ...EMPTY_RESOURCES, wood: 100, food: 100 })).toBe(200)
    expect(addStock(held, { ...EMPTY_RESOURCES, coin: 8 })).toEqual({ ...held, coin: 10 })
    const stock = { ...EMPTY_RESOURCES, wood: 100, food: 100 }
    expect(storageTotal(stock)).toBe(200)

    const normal = storeResource(stock, 'wood', 20, 2000)
    expect(normal.stock.wood).toBe(120)
    expect(normal.accepted).toBe(20)
    // 别的种类不动
    expect(normal.stock.stone).toBe(0)
    expect(normal.stock.food).toBe(100)

    // 只剩 5 格：只放 5，交回 5
    const tight = storeResource(stock, 'wood', 20, 205)
    expect(tight.stock.wood).toBe(105)
    expect(tight.accepted).toBe(5)

    // 一点都放不进去：同一份对象，不用写回世界
    const full = storeResource(stock, 'wood', 20, 200)
    expect(full.stock).toBe(stock)
    expect(full.accepted).toBe(0)

    // 非正数不当增加
    expect(storeResource(stock, 'wood', 0, 2000).stock).toBe(stock)
    expect(storeResource(stock, 'wood', -5, 2000).accepted).toBe(0)

    // 金币不占容量，也不从仓储货物入口进
    expect(storeResource({ ...EMPTY_RESOURCES, coin: 500 }, 'wood', 20, 200).accepted).toBe(20)
    expect(storeResource({ ...EMPTY_RESOURCES, coin: 500 }, 'coin', 10, 200).accepted).toBe(0)
  })

  it('趋势方向：净速率到 ±0.3 才算方向，恰好压线也算；coin 用 ±0.01 小死区', () => {
    const band = TREND_RATE_DEADBAND
    expect({
      at: trendFromRate(band, band),
      above: trendFromRate(band + 0.01, band),
      below: trendFromRate(band - 0.01, band),
      middle: trendFromRate(0, band),
      downAt: trendFromRate(-band, band),
      downBelow: trendFromRate(-band - 0.01, band),
      coinAt: trendFromRate(COIN_TREND_DEADBAND, COIN_TREND_DEADBAND),
      coinBelow: trendFromRate(COIN_TREND_DEADBAND - 0.001, COIN_TREND_DEADBAND),
    }).toEqual({
      at: 'up',
      above: 'up',
      below: 'flat',
      middle: 'flat',
      downAt: 'down',
      downBelow: 'down',
      coinAt: 'up',
      coinBelow: 'flat',
    })
  })

  it('数值文本按千进位，且任意合法输入不超过 5 个字符', () => {
    expect(formatResource(20)).toBe('20')
    expect(formatResource(99.333)).toBe('99')
    expect(formatResource(0.04)).toBe('0')
    expect(formatResource(1000)).toBe('1000')
    expect(formatResource(1200)).toBe('1.20K')
    expect(formatResource(12000)).toBe('12.0K')
    expect(formatResource(120000)).toBe('120K')
    expect(formatResource(9999)).toBe('10.0K')
    expect(formatResource(999999)).toBe('1.00M')

    // 任意合法输入：不超过 5 个字符、小数点最多一个
    const samples = [
      0, 0.04, 99.333, 999.96, 1001, 9999, 99950, 999499, 999949, 999999,
      999999999, 999999999999, Number.MAX_SAFE_INTEGER,
    ]
    for (const value of samples) {
      const text = formatResource(value)
      expect(text.length).toBeLessThanOrEqual(5)
      expect(text.split('.').length).toBeLessThanOrEqual(2)
    }
  })
})
