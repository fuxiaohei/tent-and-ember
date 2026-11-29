import { describe, expect, it } from 'vitest'
import { DEFAULT_RESOURCES } from '@src/game/core/balance'
import {
  canAfford,
  formatResource,
  resourceStockOf,
  spendResources,
  storageTotal,
  storeResource,
  trendOf,
  type ResourceCost,
} from '@src/game/core/resources'

describe('资源', () => {
  it('不传参数就回落到默认表；resource 参数四项全设，非法值回落', () => {
    expect(resourceStockOf(null)).toEqual(DEFAULT_RESOURCES)

    // resource 参数把四项都设成它，0 是合法值
    expect(resourceStockOf('1000')).toEqual({ wood: 1000, stone: 1000, food: 1000, fish: 1000 })
    expect(resourceStockOf('0')).toEqual({ wood: 0, stone: 0, food: 0, fish: 0 })

    // 非法参数回落默认表
    for (const raw of ['', '-5', '1.5', 'abc', ' 1000', '99999999999999999999']) {
      expect(resourceStockOf(raw)).toEqual(DEFAULT_RESOURCES)
    }
  })

  it('建造费用够不够；扣费按传入顺序跨仓储扣，不够时输入不动', () => {
    const cost: readonly ResourceCost[] = [
      { kind: 'wood', amount: 80 },
      { kind: 'stone', amount: 20 },
    ]
    const rich = { wood: 80, stone: 20, food: 0, fish: 0 }
    expect(canAfford(rich, cost)).toBe(true)
    expect(canAfford({ ...rich, stone: 19 }, cost)).toBe(false)
    expect(canAfford({ ...rich, wood: 79 }, cost)).toBe(false)
    expect(canAfford({ wood: 0, stone: 0, food: 0, fish: 0 }, [])).toBe(true)

    // 先扣营地那份，缺的再从仓库补：营地 30 木全扣，仓库再扣 50 木 + 20 石
    const camp = { wood: 30, stone: 0, food: 0, fish: 0 }
    const warehouse = { wood: 100, stone: 25, food: 0, fish: 0 }
    const paid = spendResources([camp, warehouse], cost)!
    expect(paid[0]).toEqual({ wood: 0, stone: 0, food: 0, fish: 0 })
    expect(paid[1]).toEqual({ wood: 50, stone: 5, food: 0, fish: 0 })

    // 合计不够：交回 null，两份库存都不动
    expect(spendResources([camp, { ...warehouse, wood: 49 }], cost)).toBeNull()
    expect(camp).toEqual({ wood: 30, stone: 0, food: 0, fish: 0 })
    expect(warehouse).toEqual({ wood: 100, stone: 25, food: 0, fish: 0 })
  })

  it('仓储合计按四种相加；放资源撞上容量只放进剩下的，交回真正放进去的量', () => {
    const stock = { wood: 100, stone: 0, food: 100, fish: 0 }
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
  })

  it('趋势按 1 小时内的变化判方向，差值 0 是平', () => {
    expect(trendOf(20, 25)).toBe('up')
    expect(trendOf(20, 15)).toBe('down')
    expect(trendOf(20, 20)).toBe('flat')
    expect(trendOf(0, 0)).toBe('flat')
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
