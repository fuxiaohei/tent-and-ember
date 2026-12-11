import { describe, expect, it } from 'vitest'
import { DEFAULT_RESOURCES } from '@src/game/core/balance'
import {
  addStock,
  canAfford,
  formatResource,
  resourceRowsOf,
  resourceStockOf,
  spendResources,
  storageTotal,
  storeResource,
  EMPTY_RESOURCES,
  FLAT_TREND,
  RESOURCE_KINDS,
  trendStep,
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

  it('资源栏分档：AGE I 一行，AGE II 金币跟在第二行，AGE III 黏土与砖挤进第二行、金属工具金币走第三行', () => {
    expect({
      age1: resourceRowsOf(1),
      age2: resourceRowsOf(2),
      age3: resourceRowsOf(3),
    }).toEqual({
      age1: [['wood', 'stone', 'food', 'fish']],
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

  it('新三种算进存量与相加；金币不计入仓储容量', () => {
    const held = { ...EMPTY_RESOURCES, wood: 100, food: 100, plank: 5, 'smoked-fish': 3, coin: 2 }
    expect(storageTotal(held)).toBe(208)
    expect(storageTotal({ ...EMPTY_RESOURCES, coin: 100 })).toBe(0)
    expect(storageTotal({ ...EMPTY_RESOURCES, wood: 100, food: 100 })).toBe(200)
    expect(addStock(held, { ...EMPTY_RESOURCES, coin: 8 })).toEqual({ ...held, coin: 10 })
  })

  it('仓储合计只算货物；放资源撞上容量只放进剩下的，交回真正放进去的量', () => {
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

  it('趋势：差值进死区归平，不把产量零头当方向；方向要连续两个采样同向才翻', () => {
    expect(trendStep(FLAT_TREND, 20, 20.4)).toEqual(FLAT_TREND)
    expect(trendStep({ shown: 'up', pending: null }, 20, 19.7)).toEqual(FLAT_TREND)
    // 死区把记着的反向也清了
    expect(trendStep({ shown: 'up', pending: 'down' }, 20, 20)).toEqual(FLAT_TREND)

    // 平 → 涨：第一拍记着不动，第二拍才翻
    const first = trendStep(FLAT_TREND, 20, 22)
    expect(first).toEqual({ shown: 'flat', pending: 'up' })
    expect(trendStep(first, 22, 24)).toEqual({ shown: 'up', pending: null })
    // 涨 → 跌：同样先维持一拍再翻
    const turn = trendStep({ shown: 'up', pending: null }, 24, 23)
    expect(turn).toEqual({ shown: 'up', pending: 'down' })
    expect(trendStep(turn, 23, 22)).toEqual({ shown: 'down', pending: null })
    // 反向只来一拍就回原向：记着的反向作废，再来反向重新数两拍
    const wobble = trendStep({ shown: 'up', pending: 'down' }, 22, 23)
    expect(trendStep(wobble, 23, 22)).toEqual({ shown: 'up', pending: 'down' })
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
