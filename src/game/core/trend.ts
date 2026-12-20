/**
 * 资源趋势：按「生产速率 − 消费速率」的净速率判方向，不看仓储搬运。
 *
 * 速率按评估时刻的游戏小时算：采集与加工跟昼夜两档节奏走，渔场与种植园冬季停；
 * 消耗是口粮 / 柴火 / 维护的常态项，建造、买科技、商队这些一次性事件流不进来；
 * coin 只有税收摊进来，用单独的小死区。
 */
import {
  COIN_TREND_DEADBAND,
  CROP_SPECS,
  DAY_GAME_SECONDS,
  TREND_RATE_DEADBAND,
  VILLAGER_FUEL_GAME_SECONDS,
  VILLAGER_MEAL_GAME_SECONDS,
  VILLAGER_WINTER_MEAL_GAME_SECONDS,
  workHoursOf,
} from '@src/game/core/balance'
import { MEAL_VALUE, upkeepCostOf, type MealKind } from '@src/game/core/consumption'
import { isWorkHour } from '@src/game/core/gameTime'
import { gatherRateAt, type ProcessTiming } from '@src/game/core/hex/harvest'
import type { CropId } from '@src/game/core/hex/specimens'
import {
  EMPTY_RESOURCES,
  kindsTable,
  RESOURCE_KINDS,
  trendFromRate,
  type ProcessRecipe,
  type ResourceKind,
  type ResourceStock,
  type TrendStates,
} from '@src/game/core/resources'
import { taxCoinsOf } from '@src/game/core/tax'

/** 一游戏小时的秒数 */
const HOUR_SECONDS = 3600

/**
 * 评估时刻的整半点量化：速率参数按所在半点取（每小时 30 分，和整点的扣粮错开）；
 * 翻向是大体的，不卡换季 / 黄昏的瞬间。
 */
export function trendSlotAt(now: number): number {
  return Math.floor((now - HOUR_SECONDS / 2) / HOUR_SECONDS) * HOUR_SECONDS + HOUR_SECONDS / 2
}

/** 一座采集场的速率事实：`efficiency` 是效率 × 机械倍率 */
export interface GatherRateFact {
  readonly resource: ResourceKind
  readonly timing: ProcessTiming
  readonly efficiency: number
  /** 有活可干：有采集目标、场里不满仓 */
  readonly ready: boolean
}

/** 一座加工坊的速率事实 */
export interface ProcessRateFact {
  readonly recipe: ProcessRecipe
  readonly timing: ProcessTiming
  readonly efficiency: number
  /** 能开工：原料各够一件、产品不满仓 */
  readonly ready: boolean
}

/** 一座种植园的速率事实 */
export interface FarmRateFact {
  readonly crop: CropId
  readonly efficiency: number
  /** 有熟田可采、场里不满仓 */
  readonly ready: boolean
}

/** 算净速率要的全部事实：时刻按游戏小时给 */
export interface TrendFacts {
  /** 评估时刻的当天小时数 */
  readonly hours: number
  readonly winter: boolean
  readonly people: number
  /** 已建成的建筑数（含营地），维护费按它收 */
  readonly buildings: number
  readonly age: number
  /** 年景柴火倍率 */
  readonly fuelRate: number
  /** 全城仓储合计：口粮拆分权重与「存量归 0 停计」的门 */
  readonly stock: ResourceStock
  readonly mealChoices: readonly MealKind[]
  readonly gather: readonly GatherRateFact[]
  readonly process: readonly ProcessRateFact[]
  readonly farms: readonly FarmRateFact[]
}

/** 每种资源的净速率（点/游戏小时），形状复用存量表 */
export function resourceRates(facts: TrendFacts): ResourceStock {
  const rates: Record<ResourceKind, number> = { ...EMPTY_RESOURCES }
  const add = (kind: ResourceKind, amount: number): void => {
    if (amount !== 0) rates[kind] += amount
  }

  for (const site of facts.gather) {
    if (!site.ready || (site.timing.pausesWhenFrozen === true && facts.winter)) continue
    add(site.resource, gatherRateAt(site.timing, facts.hours) * HOUR_SECONDS * site.efficiency)
  }
  for (const shop of facts.process) {
    if (!shop.ready) continue
    const output = gatherRateAt(shop.timing, facts.hours) * HOUR_SECONDS * shop.efficiency
    add(shop.recipe.output, output)
    for (const kind of RESOURCE_KINDS) {
      const amount = shop.recipe.inputs[kind] ?? 0
      if (amount > 0) add(kind, -output * amount)
    }
  }
  for (const farm of facts.farms) {
    if (!farm.ready || facts.winter) continue
    if (!isWorkHour(facts.hours, workHoursOf('plantation'))) continue
    add('food', CROP_SPECS[farm.crop].harvestPerHour * farm.efficiency)
  }

  // 口粮：按勾选口粮的存量加权拆到各货（权重同 `pickMealKind`）；某货存量 0 就不担份额
  const mealShare =
    (HOUR_SECONDS / (facts.winter ? VILLAGER_WINTER_MEAL_GAME_SECONDS : VILLAGER_MEAL_GAME_SECONDS)) *
    facts.people
  let mealWeight = 0
  for (const kind of facts.mealChoices) mealWeight += facts.stock[kind] * MEAL_VALUE[kind]
  if (mealWeight > 0) {
    for (const kind of facts.mealChoices) {
      add(kind, -(mealShare * facts.stock[kind]) / mealWeight)
    }
  }

  // 冬季柴火：每人 6 小时 1 点 × 年景倍率
  if (facts.winter && facts.stock.wood > 0) {
    add('wood', -((HOUR_SECONDS / VILLAGER_FUEL_GAME_SECONDS) * facts.people * facts.fuelRate))
  }

  // 建筑维护：每座每天 1 木、AGE2 起每两座向上取整 1 石，摊到小时
  const upkeep = upkeepCostOf(facts.buildings, facts.age)
  const upkeepShare = HOUR_SECONDS / DAY_GAME_SECONDS
  if (facts.stock.wood > 0) add('wood', -upkeep.wood * upkeepShare)
  if (facts.stock.stone > 0) add('stone', -upkeep.stone * upkeepShare)

  // coin：税收摊到 24 小时，唯一常态增长
  add('coin', (taxCoinsOf(facts.people) / DAY_GAME_SECONDS) * HOUR_SECONDS)

  return { ...rates }
}

/** 净速率 → 全部资源的趋势方向；coin 用单独的小死区 */
export function resourceTrends(facts: TrendFacts): TrendStates {
  const rates = resourceRates(facts)
  return kindsTable((kind) =>
    trendFromRate(rates[kind], kind === 'coin' ? COIN_TREND_DEADBAND : TREND_RATE_DEADBAND),
  )
}
