import { describe, expect, it } from 'vitest'
import { BRICK_KILN_RECIPE, BRICK_KILN_TIMING } from '@src/game/core/brickKiln'
import { GATHER_SPECS, LUMBER_GATHER, type ProcessTiming } from '@src/game/core/hex/harvest'
import type { CropId } from '@src/game/core/hex/specimens'
import { EMPTY_RESOURCES, type ProcessRecipe, type ResourceStock } from '@src/game/core/resources'
import { SAWMILL_RECIPE, SAWMILL_TIMING } from '@src/game/core/sawmill'
import {
  resourceRates,
  resourceTrends,
  trendSlotAt,
  type FarmRateFact,
  type GatherRateFact,
  type ProcessRateFact,
  type TrendFacts,
} from '@src/game/core/trend'

const stockOf = (over: Partial<ResourceStock> = {}): ResourceStock => ({
  ...EMPTY_RESOURCES,
  wood: 100,
  stone: 100,
  food: 100,
  fish: 100,
  ...over,
})

const facts = (over: Partial<TrendFacts>): TrendFacts => ({
  hours: 12,
  winter: false,
  people: 0,
  buildings: 0,
  age: 1,
  fuelRate: 1,
  stock: stockOf(),
  mealChoices: ['food', 'fish'],
  gather: [],
  process: [],
  farms: [],
  ...over,
})

const gather = (over: Partial<GatherRateFact> = {}): GatherRateFact => ({
  resource: 'wood',
  timing: LUMBER_GATHER,
  efficiency: 1,
  ready: true,
  ...over,
})

const fishery = (over: Partial<GatherRateFact> = {}): GatherRateFact => ({
  resource: 'fish',
  timing: GATHER_SPECS['fishery']!,
  efficiency: 1,
  ready: true,
  ...over,
})

const shop = (
  recipe: ProcessRecipe,
  timing: ProcessTiming,
  over: Partial<ProcessRateFact> = {},
): ProcessRateFact => ({ recipe, timing, efficiency: 1, ready: true, ...over })

const farm = (crop: CropId, over: Partial<FarmRateFact> = {}): FarmRateFact => ({
  crop,
  efficiency: 1,
  ready: true,
  ...over,
})

describe('资源趋势净速率', () => {
  it('采集跟昼夜两档节奏走，效率乘进去；没活不计，渔场冬季归 0', () => {
    const at = (hours: number, over: Partial<GatherRateFact> = {}): number =>
      resourceRates(facts({ hours, gather: [gather(over)] })).wood
    expect({
      day: at(12),
      night: at(22),
      half: at(12, { efficiency: 0.5 }),
      idle: at(12, { ready: false }),
    }).toEqual({ day: 1, night: 0.5, half: 0.5, idle: 0 })

    expect({
      day: resourceRates(facts({ hours: 12, gather: [fishery()] })).fish,
      frozen: resourceRates(facts({ hours: 12, winter: true, gather: [fishery()] })).fish,
    }).toEqual({ day: 1, frozen: 0 })
  })

  it('加工按配方比出正负项；断料 / 满仓时正负一起归 0', () => {
    // 锯木厂白天 3 小时一块板、每块吃 2 木
    const mill = resourceRates(facts({ hours: 12, process: [shop(SAWMILL_RECIPE, SAWMILL_TIMING)] }))
    expect(mill.plank).toBeCloseTo(1 / 3)
    expect(mill.wood).toBeCloseTo(-2 / 3)

    // 砖窑白天 4.5 小时一块砖、每块吃 2 木 + 2 黏土
    const kiln = resourceRates(
      facts({ hours: 12, process: [shop(BRICK_KILN_RECIPE, BRICK_KILN_TIMING)] }),
    )
    expect(kiln.brick).toBeCloseTo(1 / 4.5)
    expect(kiln.wood).toBeCloseTo(-2 / 4.5)
    expect(kiln.clay).toBeCloseTo(-2 / 4.5)

    const stopped = resourceRates(
      facts({ hours: 12, process: [shop(SAWMILL_RECIPE, SAWMILL_TIMING, { ready: false })] }),
    )
    expect({ plank: stopped.plank, wood: stopped.wood }).toEqual({ plank: 0, wood: 0 })
  })

  it('种植园熟田按采摘速率计食物，只算工作时段，冬季停', () => {
    const at = (hours: number, winter = false, crop: CropId = 'berry', ready = true): number =>
      resourceRates(facts({ hours, winter, farms: [farm(crop, { ready })] })).food
    expect({
      day: at(12),
      night: at(22),
      winter: at(12, true),
      noRipe: at(12, false, 'berry', false),
      corn: at(12, false, 'corn'),
    }).toEqual({ day: 4, night: 0, winter: 0, noRipe: 0, corn: 6 })
  })

  it('口粮按勾选货的存量加权拆分；熏鱼按 3 份折，某货存量 0 就不担份额', () => {
    // 4 人平时每人 1/12 份；食物与鱼各半存量 → 各担一半
    const even = resourceRates(
      facts({ people: 4, stock: stockOf({ food: 50, fish: 50 }), mealChoices: ['food', 'fish'] }),
    )
    expect(even.food).toBeCloseTo(-4 / 12 / 2)
    expect(even.fish).toBeCloseTo(-4 / 12 / 2)

    // 鱼仓空了：全落在食物上
    const empty = resourceRates(
      facts({ people: 4, stock: stockOf({ food: 50, fish: 0 }), mealChoices: ['food', 'fish'] }),
    )
    expect({ food: empty.food, fish: empty.fish }).toEqual({ food: empty.food, fish: 0 })
    expect(empty.food).toBeCloseTo(-4 / 12)

    // 熏鱼 1 条顶 3 份：只吃熏鱼时扣账按条数是份额的 1/3
    const smoked = resourceRates(
      facts({
        people: 4,
        stock: stockOf({ 'smoked-fish': 30 }),
        mealChoices: ['smoked-fish'],
      }),
    )
    // 没勾的食物 100 存量也不担份额
    expect(smoked.food).toBe(0)
    expect(smoked['smoked-fish']).toBeCloseTo(-4 / 12 / 3)
  })

  it('柴火与维护按人 / 座数摊；冬天吃 1/8 烧 1/8，AGE1 不收石头，存量 0 停计', () => {
    // 冬天 4 人：吃 4/8、烧 4/8 × 年景倍率
    const winter = resourceRates(
      facts({ people: 4, winter: true, fuelRate: 1.3, stock: stockOf({ food: 100, fish: 0 }) }),
    )
    expect(winter.food).toBeCloseTo(-4 / 8)
    expect(winter.wood).toBeCloseTo(-(4 / 8) * 1.3)

    // 5 座建筑：AGE1 只收木 5/24；AGE2 起加石 3/24
    const age1 = resourceRates(facts({ buildings: 5, age: 1 }))
    const age2 = resourceRates(facts({ buildings: 5, age: 2 }))
    expect(age1.wood).toBeCloseTo(-5 / 24)
    expect(age1.stone).toBe(0)
    expect(age2.stone).toBeCloseTo(-3 / 24)

    // 存量归 0 后消耗停计，缺口不表现为向下
    const dry = resourceRates(
      facts({ people: 4, buildings: 5, age: 2, winter: true, stock: EMPTY_RESOURCES }),
    )
    expect({ food: dry.food, wood: dry.wood, stone: dry.stone }).toEqual({
      food: 0,
      wood: 0,
      stone: 0,
    })
  })

  it('coin 只有税收摊到小时；趋势按小死区分段', () => {
    // 5 人 1 组：每天 2 金币 → 2/24 每小时
    expect(resourceRates(facts({ people: 5 })).coin).toBeCloseTo(2 / 24)
    expect(resourceRates(facts({ people: 4 })).coin).toBe(0)
    expect({
      five: resourceTrends(facts({ people: 5 })).coin,
      four: resourceTrends(facts({ people: 4 })).coin,
    }).toEqual({ five: 'up', four: 'flat' })
  })

  it('净速率按 0.3 分向：白天伐木扣维护向上，夜里同一阵持平', () => {
    // 1 座伐木场 + 1 座营地维护 2/24；效率 0.5（单人干双人岗）
    const half = { efficiency: 0.5 }
    expect({
      day: resourceTrends(facts({ hours: 12, buildings: 2, gather: [gather(half)] })).wood,
      night: resourceTrends(facts({ hours: 22, buildings: 2, gather: [gather(half)] })).wood,
    }).toEqual({ day: 'up', night: 'flat' })
  })

  it('评估时刻量化到整半点：每小时 30 分一格，跟整点错开', () => {
    expect({
      before: trendSlotAt(18 * 3600 + 29 * 60),
      at: trendSlotAt(18 * 3600 + 30 * 60),
      after: trendSlotAt(18 * 3600 + 31 * 60),
    }).toEqual({
      before: 17 * 3600 + 1800,
      at: 18 * 3600 + 1800,
      after: 18 * 3600 + 1800,
    })
  })
})
