import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MEAL_KINDS,
  MEAL_KINDS,
  consumeCycle,
  dailyConsumptionOf,
  winterConsumptionOf,
  mealRng,
  mealPeopleOf,
  normalizeMealChoices,
  pickMealKind,
  toggleMealChoice,
  upkeepCostOf,
  type MealKind,
  type PersonMiss,
} from '@src/game/core/consumption'
import { EMPTY_RESOURCES } from '@src/game/core/resources'

const stock = (overrides: Partial<typeof EMPTY_RESOURCES> = {}): typeof EMPTY_RESOURCES => ({
  ...EMPTY_RESOURCES,
  ...overrides,
})

const fixedRng =
  (value: number): (() => number) =>
  () =>
    value

describe('人口消耗', () => {
  it('按食物 / 鱼余量加权抽，单边为 0 时必选另一边，两边都空返回 null', () => {
    const balanced = stock({ food: 90, fish: 10 })
    expect(pickMealKind(balanced, 0.5)).toBe('food')
    expect(pickMealKind(balanced, 0.95)).toBe('fish')
    expect(pickMealKind(stock({ food: 1 }), 0.999)).toBe('food')
    expect(pickMealKind(stock({ fish: 1 }), 0)).toBe('fish')
    expect(pickMealKind(stock(), 0.5)).toBeNull()
  })

  it('按人头逐个扣食物 / 鱼，不够只扣到 0 并记缺口；冬天扣柴、非冬天不动', () => {
    const mixed = consumeCycle(stock({ food: 2, fish: 2 }), 4, false, fixedRng(0))
    expect(mixed.tally).toEqual({ food: 2, fish: 2, smokedFish: 0, wood: 0, unfed: 0, cold: 0 })
    expect(mixed.stock).toMatchObject({ food: 0, fish: 0 })

    const short = consumeCycle(stock({ food: 2 }), 4, false, fixedRng(0.5))
    expect(short.tally).toEqual({ food: 2, fish: 0, smokedFish: 0, wood: 0, unfed: 2, cold: 0 })
    expect(short.stock.food).toBe(0)

    const winter = consumeCycle(stock({ food: 4, wood: 3 }), 4, true, fixedRng(0.5))
    expect(winter.tally).toEqual({ food: 4, fish: 0, smokedFish: 0, wood: 3, unfed: 0, cold: 1 })
    expect(winter.stock.wood).toBe(0)

    const spring = consumeCycle(stock({ food: 4, wood: 3 }), 4, false, fixedRng(0.5))
    expect(spring.tally).toMatchObject({ wood: 0, cold: 0 })
    expect(spring.stock.wood).toBe(3)
  })

  it('同一局同一餐随机序列可复现；缺额按人头逐个记，合计恒等于 tally', () => {
    const first = mealRng(123, 7)
    const second = mealRng(123, 7)
    expect([first(), first(), first()]).toEqual([second(), second(), second()])

    const sum = (people: readonly PersonMiss[], key: keyof PersonMiss): number =>
      people.reduce((total, miss) => total + miss[key], 0)
    // 空仓、冬天：三个人都没吃上、没柴烧；粮足就一齐为 0
    const starved = consumeCycle(EMPTY_RESOURCES, 3, true, mealRng(7, 1), 1 / 12, 1 / 8)
    const full = consumeCycle(
      { ...EMPTY_RESOURCES, food: 10, wood: 10 },
      3,
      true,
      mealRng(7, 1),
      1 / 12,
      1 / 8,
    )
    const ids = [4, 1, 3, 2]
    const order = mealPeopleOf(7, 5, ids)
    expect({
      heads: starved.people.length,
      unfed: sum(starved.people, 'unfed'),
      cold: sum(starved.people, 'cold'),
      fullMisses: sum(full.people, 'unfed') + sum(full.people, 'cold'),
      sameOrder: mealPeopleOf(7, 5, ids),
      sorted: [...order].sort((a, b) => a - b),
    }).toEqual({
      heads: 3,
      unfed: starved.tally.unfed,
      cold: starved.tally.cold,
      fullMisses: 0,
      sameOrder: order,
      sorted: [...ids].sort((a, b) => a - b),
    })
  })

  it('按小时只扣每人 1/12 份、柴火 1/8 份；不改入参，没有居民时什么都不扣', () => {
    const hourly = consumeCycle(stock({ food: 10 }), 4, false, fixedRng(0), 1 / 12)
    expect(hourly.tally.food).toBeCloseTo(4 / 12)
    expect(hourly.tally.unfed).toBe(0)
    expect(hourly.stock.food).toBeCloseTo(10 - 4 / 12)

    // 不传 fuelShare 时柴火跟口粮同一份
    const winterHourly = consumeCycle(stock({ food: 10, wood: 10 }), 4, true, fixedRng(0), 1 / 12)
    expect(winterHourly.tally.wood).toBeCloseTo(4 / 12)
    expect(winterHourly.stock.wood).toBeCloseTo(10 - 4 / 12)

    const winter = consumeCycle(stock({ food: 10, wood: 10 }), 4, true, fixedRng(0), 1 / 12, 1 / 8)
    expect(winter.tally.food).toBeCloseTo(4 / 12)
    expect(winter.tally.wood).toBeCloseTo(4 / 8)

    const before = stock({ food: 3, fish: 2, wood: 1 })
    const result = consumeCycle(before, 0, true, fixedRng(0.5))
    expect(result.stock).toEqual(before)
    expect(result.tally).toEqual({ food: 0, fish: 0, smokedFish: 0, wood: 0, unfed: 0, cold: 0 })
    expect(before).toEqual({ ...EMPTY_RESOURCES, food: 3, fish: 2, wood: 1 })
  })

  it('维护费：木头每座 1 点不变；石头每两座向上取整 1 点、AGE2 起才收，AGE1 只吃木头', () => {
    expect({
      age1: [0, 1, 2, 3, 5].map((count) => upkeepCostOf(count, 1)),
      age2: [0, 1, 2, 3, 5].map((count) => upkeepCostOf(count, 2)),
    }).toEqual({
      age1: [
        { wood: 0, stone: 0 },
        { wood: 1, stone: 0 },
        { wood: 2, stone: 0 },
        { wood: 3, stone: 0 },
        { wood: 5, stone: 0 },
      ],
      age2: [
        { wood: 0, stone: 0 },
        { wood: 1, stone: 1 },
        { wood: 2, stone: 1 },
        { wood: 3, stone: 2 },
        { wood: 5, stone: 3 },
      ],
    })
  })
})

describe('口粮选择', () => {
  it('收回合法集合；开 / 关一种，关最后一种原样交回', () => {
    expect(normalizeMealChoices()).toEqual(DEFAULT_MEAL_KINDS)
    expect(normalizeMealChoices([])).toEqual(DEFAULT_MEAL_KINDS)
    expect(normalizeMealChoices(['coin'] as unknown as MealKind[])).toEqual(DEFAULT_MEAL_KINDS)
    expect(normalizeMealChoices(['fish', 'food', 'fish'])).toEqual(['food', 'fish'])
    expect(normalizeMealChoices(['smoked-fish'])).toEqual(['smoked-fish'])
    expect(normalizeMealChoices(['smoked-fish', 'fish', 'food'])).toEqual([
      'food',
      'fish',
      'smoked-fish',
    ])

    expect(toggleMealChoice(['food', 'fish'], 'smoked-fish')).toEqual([
      'food',
      'fish',
      'smoked-fish',
    ])
    expect(toggleMealChoice(['food', 'fish'], 'food')).toEqual(['fish'])
    expect(toggleMealChoice(['fish'], 'smoked-fish')).toEqual(['fish', 'smoked-fish'])
    const last = ['food'] as const
    expect(toggleMealChoice(last, 'food')).toBe(last)
  })

  it('只在勾选里按价值抽：熏鱼 1 条顶 3 份；没勾的堆成山也不抽，全空交 null', () => {
    // 食物 10、熏鱼 10：价值 10 : 30，过半就抽熏鱼
    const rich = stock({ food: 10, 'smoked-fish': 10 })
    expect(pickMealKind(rich, 0.2, ['food', 'smoked-fish'])).toBe('food')
    expect(pickMealKind(rich, 0.3, ['food', 'smoked-fish'])).toBe('smoked-fish')
    // 只有 2 条熏鱼（值 6）也还有 6/16 的权重
    const few = stock({ food: 10, 'smoked-fish': 2 })
    expect(pickMealKind(few, 0.6, ['food', 'smoked-fish'])).toBe('food')
    expect(pickMealKind(few, 0.8, ['food', 'smoked-fish'])).toBe('smoked-fish')
    // 没勾的即使堆成山也不抽
    const loaded = stock({ food: 10, fish: 999 })
    expect(pickMealKind(loaded, 0.99, ['food'])).toBe('food')
    expect(pickMealKind(stock({ fish: 10 }), 0.5, ['food'])).toBeNull()
    expect(pickMealKind(stock({ fish: 10 }), 0.5, [])).toBeNull()
  })

  it('只勾一种时另一种一口不动；只勾熏鱼 1 条顶 3 份，吃光后记缺口', () => {
    const onlyFish = stock({ food: 5, fish: 1 })
    const fed = consumeCycle(onlyFish, 1, false, fixedRng(0), 1, 1, ['fish'])
    expect({ stock: fed.stock, tally: fed.tally }).toEqual({
      stock: { ...EMPTY_RESOURCES, food: 5, fish: 0 },
      tally: { food: 0, fish: 1, smokedFish: 0, wood: 0, unfed: 0, cold: 0 },
    })
    // 鱼没了：食物还在也不能吃
    const starved = consumeCycle(fed.stock, 2, false, fixedRng(0), 1, 1, ['fish'])
    expect({ food: starved.stock.food, unfed: starved.tally.unfed }).toEqual({ food: 5, unfed: 2 })

    const three = consumeCycle(stock({ 'smoked-fish': 1 }), 3, false, fixedRng(0), 1, 1, [
      'smoked-fish',
    ])
    expect(three.stock['smoked-fish']).toBeCloseTo(0)
    expect(three.tally.smokedFish).toBeCloseTo(1)
    expect(three.tally.unfed).toBe(0)

    const four = consumeCycle(stock({ 'smoked-fish': 1 }), 4, false, fixedRng(0), 1, 1, [
      'smoked-fish',
    ])
    expect(four.stock['smoked-fish']).toBeCloseTo(0)
    expect(four.tally.smokedFish).toBeCloseTo(1)
    expect(four.tally.unfed).toBeCloseTo(1)
  })

  it('抽中的不够一份就吃光它，剩下的按口粮序补；三种全勾时抽中熏鱼仍补其余', () => {
    // 食物只剩半份：先吃它，再用鱼补剩下半份
    const split = consumeCycle(stock({ food: 0.5, fish: 5 }), 1, false, fixedRng(0), 1, 1, [
      'food',
      'fish',
    ])
    expect(split.tally).toEqual({ food: 0.5, fish: 0.5, smokedFish: 0, wood: 0, unfed: 0, cold: 0 })
    expect(split.stock.food).toBeCloseTo(0)
    expect(split.stock.fish).toBeCloseTo(4.5)

    // 只有 0.1 条熏鱼（值 0.3 份），抽中它后按序补食物
    const mixed = consumeCycle(
      stock({ food: 5, 'smoked-fish': 0.1 }),
      1,
      false,
      fixedRng(0.99),
      1,
      1,
      [...MEAL_KINDS],
    )
    expect(mixed.tally.smokedFish).toBeCloseTo(0.1)
    expect(mixed.tally.food).toBeCloseTo(0.7)
    expect(mixed.tally.unfed).toBe(0)
  })
})

describe('每天与过冬的消耗预估', () => {
  it('平时与冬天每天：口粮 2 / 3 份每人、木 1 点每座，冬天加每人 3 点柴火；石头 AGE2 起才收', () => {
    expect(dailyConsumptionOf(4, 3, false, 2)).toEqual({ meals: 8, wood: 3, stone: 2 })
    expect(dailyConsumptionOf(0, 0, false, 2)).toEqual({ meals: 0, wood: 0, stone: 0 })
    expect(dailyConsumptionOf(2, 1, false, 2)).toEqual({ meals: 4, wood: 1, stone: 1 })
    // AGE1 只吃木头：石头不收
    expect(dailyConsumptionOf(4, 3, false, 1)).toEqual({ meals: 8, wood: 3, stone: 0 })

    expect(dailyConsumptionOf(4, 3, true, 2)).toEqual({ meals: 12, wood: 15, stone: 2 })
    expect(dailyConsumptionOf(0, 2, true, 2)).toEqual({ meals: 0, wood: 2, stone: 1 })
  })

  it('过冬总量 = 冬季每天 × 天数；0 天全 0', () => {
    expect(winterConsumptionOf(4, 1, 5, 2)).toEqual({ meals: 60, wood: 65, stone: 5 })
    expect(winterConsumptionOf(4, 1, 0, 2)).toEqual({ meals: 0, wood: 0, stone: 0 })
    expect(winterConsumptionOf(2, 2, 3, 2)).toEqual({ meals: 18, wood: 24, stone: 3 })
    // AGE1 不收石头：过冬的石全是 0
    expect(winterConsumptionOf(4, 1, 5, 1)).toEqual({ meals: 60, wood: 65, stone: 0 })
  })
})

describe('年景柴火倍率', () => {
  it('fuelRate 只放大柴火：口粮不动，不吃柴的季节无处可乘；预估同源，维护不乘', () => {
    const plain = consumeCycle(stock({ food: 20, wood: 100 }), 4, true, fixedRng(0.5))
    const harsh = consumeCycle(
      stock({ food: 20, wood: 100 }),
      4,
      true,
      fixedRng(0.5),
      1,
      1,
      MEAL_KINDS,
      1.3,
    )
    expect(harsh.tally.food).toBe(plain.tally.food)
    expect(harsh.tally.wood).toBeCloseTo(plain.tally.wood * 1.3, 6)
    const summer = consumeCycle(
      stock({ food: 20, wood: 100 }),
      4,
      false,
      fixedRng(0.5),
      1,
      1,
      MEAL_KINDS,
      1.3,
    )
    expect(summer.tally.wood).toBe(0)

    const daily = dailyConsumptionOf(4, 3, true, 2)
    const warm = dailyConsumptionOf(4, 3, true, 2, 0.7)
    expect(warm.meals).toBe(daily.meals)
    expect(warm.stone).toBe(daily.stone)
    // 没有维护时柴火整个 ×0.7
    expect(dailyConsumptionOf(4, 0, true, 2, 0.7).wood).toBeCloseTo(
      dailyConsumptionOf(4, 0, true, 2).wood * 0.7,
      6,
    )
    // 维护不吃乘数：带不带建筑，柴火的差额一样
    const fuelDelta = (buildings: number): number =>
      dailyConsumptionOf(4, buildings, true, 2, 0.7).wood -
      dailyConsumptionOf(4, buildings, true, 2).wood
    expect(fuelDelta(3)).toBeCloseTo(fuelDelta(0), 6)
    // 过冬总量同档
    const winter = winterConsumptionOf(4, 3, 5, 2, 0.7)
    expect(winter.meals).toBe(daily.meals * 5)
    expect(winter.wood).toBeCloseTo(warm.wood * 5, 6)
    expect(winter.stone).toBe(daily.stone * 5)
    // 不吃柴的季节：乘数无处可乘
    expect(dailyConsumptionOf(4, 3, false, 2, 0.7)).toEqual(dailyConsumptionOf(4, 3, false, 2))
  })
})
