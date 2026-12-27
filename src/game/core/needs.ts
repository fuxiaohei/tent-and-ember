/**
 * 吃饭烧柴：每天按人头从库存扣粮（鱼）与柴（木），缺了记到人。
 *
 * 一人一份缺额（0~1 的分数）：没吃到的口粮 / 没烧到的柴，吃饱 / 烤火各撑一份采集
 * 速率，缺哪条慢多少。吃 / 烧顺序每天摇一个置换 —— 同局同天同结果。
 *
 * 只产数据，不依赖 three / DOM。
 */
import {
  SNOW_WORK_RATE,
  VILLAGER_FUEL_WOOD,
  VILLAGER_MEAL_FISH,
  WINTER_FUEL_MULTIPLIER,
  WORK_RATE_PER_MISS,
} from '@src/game/core/balance'
import { mixSeed, mulberry32, shuffle } from '@src/game/core/random'
import type { ResourceStock } from '@src/game/core/resources'
import type { Weather } from '@src/game/core/weather'

/** 吃 / 烧顺序的置换盐：跟别的随机域分开 */
const NEEDS_ORDER_SALT = 8377

/** 一人一天的缺额：没吃到的口粮 / 没烧到的柴（0~1 的分数，半份算半缺） */
export interface NeedsMiss {
  readonly villagerId: number
  readonly unfed: number
  readonly cold: number
}

/** 一天结算的结果：扣完的库存 + 每人一份缺额（跟 `ids` 同序） */
export interface NeedsSettled {
  readonly stock: ResourceStock
  readonly misses: readonly NeedsMiss[]
}

/** 当天吃 / 烧的顺序：同局同天同结果 */
export function needsOrderOf(
  mapSeed: number,
  dayIndex: number,
  ids: readonly number[],
): readonly number[] {
  return shuffle(ids, mulberry32(mixSeed(mapSeed, dayIndex, NEEDS_ORDER_SALT)))
}

/**
 * 一天的结算：按摇好的顺序逐人吃一份鱼、烧一份木（冬天柴翻倍），
 * 库存减到 0 为止，断在哪个人就记哪个人的缺额。
 */
export function settleNeeds(
  stock: ResourceStock,
  ids: readonly number[],
  winter: boolean,
  dayIndex: number,
  mapSeed: number,
): NeedsSettled {
  const fuel = VILLAGER_FUEL_WOOD * (winter ? WINTER_FUEL_MULTIPLIER : 1)
  const missed = new Map<number, NeedsMiss>()
  let next = stock
  for (const villagerId of needsOrderOf(mapSeed, dayIndex, ids)) {
    const eaten = Math.min(VILLAGER_MEAL_FISH, next.fish)
    const burned = Math.min(fuel, next.wood)
    next = { ...next, fish: next.fish - eaten, wood: next.wood - burned }
    missed.set(villagerId, {
      villagerId,
      unfed: (VILLAGER_MEAL_FISH - eaten) / VILLAGER_MEAL_FISH,
      cold: (fuel - burned) / fuel,
    })
  }
  return {
    stock: next,
    misses: ids.map((villagerId) => missed.get(villagerId) ?? { villagerId, unfed: 0, cold: 0 }),
  }
}

/** 采集速率：缺哪条慢哪截（全齐 1，两条全缺 1 − 2×`WORK_RATE_PER_MISS`） */
export function needsRateOf(miss: NeedsMiss): number {
  return 1 - WORK_RATE_PER_MISS * miss.unfed - WORK_RATE_PER_MISS * miss.cold
}

/** 采集速率 × 天气：雪天再打一截 */
export function workRateOf(miss: NeedsMiss, weather: Weather): number {
  return needsRateOf(miss) * (weather === 'snow' ? SNOW_WORK_RATE : 1)
}
