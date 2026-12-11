/**
 * 盛办的花费规则：口粮 / 柴火按人头，金币按人均费率折成整数。
 * 费率在带内按「种子 + 年份」摇，同一年恒定、年年可以不同（同商队定价的口径）。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { FESTIVAL_COIN_RATE, FESTIVAL_FOOD, FESTIVAL_FUEL } from '@src/game/core/balance'
import { hashUnit, mixSeed } from '@src/game/core/random'

/** 一场盛办的三样花费 */
export interface FestivalCost {
  readonly food: number
  readonly wood: number
  readonly coins: number
}

/** 人均金币费率的随机盐：和商队定价 / 心情抖动分开 */
const FESTIVAL_COIN_SALT = 7457

/** 这一年盛办的花费：`people` 是人头，金币费率按「种子 + 年份」摇 */
export function festivalCostOf(people: number, seed: number, year: number): FestivalCost {
  const [low, high] = FESTIVAL_COIN_RATE
  const rate = low + hashUnit(mixSeed(seed, year), FESTIVAL_COIN_SALT) * (high - low)
  return {
    food: people * FESTIVAL_FOOD,
    wood: people * FESTIVAL_FUEL,
    coins: Math.round(people * rate),
  }
}
