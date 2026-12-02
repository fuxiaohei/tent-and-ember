import { describe, expect, it } from 'vitest'
import { consumeCycle, mealRng, pickMealKind, upkeepCostOf } from '@src/game/core/consumption'
import { EMPTY_RESOURCES } from '@src/game/core/resources'

const stock = (overrides: Partial<typeof EMPTY_RESOURCES> = {}): typeof EMPTY_RESOURCES => ({
  ...EMPTY_RESOURCES,
  ...overrides,
})

const fixedRng = (value: number): (() => number) => () => value

describe('人口消耗', () => {
  it('按食物 / 鱼余量加权抽，单边为 0 时必选另一边，两边都空返回 null', () => {
    const balanced = stock({ food: 90, fish: 10 })
    expect(pickMealKind(balanced, 0.5)).toBe('food')
    expect(pickMealKind(balanced, 0.95)).toBe('fish')
    expect(pickMealKind(stock({ food: 1 }), 0.999)).toBe('food')
    expect(pickMealKind(stock({ fish: 1 }), 0)).toBe('fish')
    expect(pickMealKind(stock(), 0.5)).toBeNull()
  })

  it('按人头逐个扣食物 / 鱼；库存不足时只扣到 0 并记下没吃上的人', () => {
    const mixed = consumeCycle(stock({ food: 2, fish: 2 }), 4, false, fixedRng(0))
    expect(mixed.tally).toEqual({ food: 2, fish: 2, wood: 0, unfed: 0, cold: 0 })
    expect(mixed.stock).toMatchObject({ food: 0, fish: 0 })

    const short = consumeCycle(stock({ food: 2 }), 4, false, fixedRng(0.5))
    expect(short.tally).toEqual({ food: 2, fish: 0, wood: 0, unfed: 2, cold: 0 })
    expect(short.stock.food).toBe(0)
  })

  it('冬天按人头扣木材，不够时记下没柴的人；非冬天不动木材', () => {
    const winter = consumeCycle(stock({ food: 4, wood: 3 }), 4, true, fixedRng(0.5))
    expect(winter.tally).toEqual({ food: 4, fish: 0, wood: 3, unfed: 0, cold: 1 })
    expect(winter.stock.wood).toBe(0)

    const spring = consumeCycle(stock({ food: 4, wood: 3 }), 4, false, fixedRng(0.5))
    expect(spring.tally).toMatchObject({ wood: 0, cold: 0 })
    expect(spring.stock.wood).toBe(3)
  })

  it('同一局、同一餐的随机序列可复现', () => {
    const first = mealRng(123, 7)
    const second = mealRng(123, 7)
    expect([first(), first(), first()]).toEqual([second(), second(), second()])
  })

  it('按小时只扣每人 1/12 份，连续下降但 12 小时总量不变', () => {
    const hourly = consumeCycle(stock({ food: 10 }), 4, false, fixedRng(0), 1 / 12)
    expect(hourly.tally.food).toBeCloseTo(4 / 12)
    expect(hourly.tally.unfed).toBe(0)
    expect(hourly.stock.food).toBeCloseTo(10 - 4 / 12)

    // 不传 fuelShare 时柴火跟口粮同一份
    const winterHourly = consumeCycle(
      stock({ food: 10, wood: 10 }),
      4,
      true,
      fixedRng(0),
      1 / 12,
    )
    expect(winterHourly.tally.wood).toBeCloseTo(4 / 12)
    expect(winterHourly.stock.wood).toBeCloseTo(10 - 4 / 12)
  })

  it('柴火按自己那一份扣，与口粮份额无关', () => {
    const winter = consumeCycle(stock({ food: 10, wood: 10 }), 4, true, fixedRng(0), 1 / 12, 1 / 8)
    expect(winter.tally.food).toBeCloseTo(4 / 12)
    expect(winter.tally.wood).toBeCloseTo(4 / 8)
  })

  it('维护费：木头每座 1 点，石头每两座向上取整 1 点', () => {
    expect([0, 1, 2, 3, 5].map(upkeepCostOf)).toEqual([
      { wood: 0, stone: 0 },
      { wood: 1, stone: 1 },
      { wood: 2, stone: 1 },
      { wood: 3, stone: 2 },
      { wood: 5, stone: 3 },
    ])
  })

  it('不改入参；没有居民时什么都不扣', () => {
    const before = stock({ food: 3, fish: 2, wood: 1 })
    const result = consumeCycle(before, 0, true, fixedRng(0.5))
    expect(result.stock).toEqual(before)
    expect(result.tally).toEqual({ food: 0, fish: 0, wood: 0, unfed: 0, cold: 0 })
    expect(before).toEqual({ ...EMPTY_RESOURCES, food: 3, fish: 2, wood: 1 })
  })
})
