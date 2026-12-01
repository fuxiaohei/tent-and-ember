/**
 * 消耗：人口按人头吃食物 / 鱼、冬天烧柴；建筑日常维护按天吃木石。
 *
 * 只产数据，不碰仓储；世界按这里算出的数量统一从营地与仓库扣。
 */
import type { ResourceStock } from '@src/game/core/resources'
import { mixSeed, mulberry32 } from '@src/game/core/random'

/** 食物 / 鱼按各自余量加权抽取的盐：换一档不会和别的随机域撞在一起 */
const CONSUMPTION_SEED_SALT = 8377

/** 一餐的消耗与缺口 */
export interface MealTally {
  readonly food: number
  readonly fish: number
  readonly wood: number
  /** 这一餐缺的食物份数（按人 × 每份计算，可以带小数） */
  readonly unfed: number
  /** 这一餐冬天缺的柴火份数 */
  readonly cold: number
}

/** 空的一餐：开局与没有居民时用 */
export const EMPTY_MEAL_TALLY: MealTally = {
  food: 0,
  fish: 0,
  wood: 0,
  unfed: 0,
  cold: 0,
}

export interface MealResult {
  readonly stock: ResourceStock
  readonly tally: MealTally
}

/**
 * 按当前余量抽这一餐吃哪种：食物权重是 `food / (food + fish)`，鱼是剩下的。
 * 两种都没有返回 `null`。
 */
export function pickMealKind(
  stock: Pick<ResourceStock, 'food' | 'fish'>,
  roll: number,
): 'food' | 'fish' | null {
  const total = stock.food + stock.fish
  if (!(total > 0)) return null
  return roll * total < stock.food ? 'food' : 'fish'
}

/** 某一餐的随机序列：同一局、同一餐永远一样，方便回放与测试 */
export function mealRng(mapSeed: number, mealIndex: number): () => number {
  return mulberry32(mixSeed(mapSeed, mealIndex, CONSUMPTION_SEED_SALT))
}

/**
 * 跑一顿饭：按人头依次抽食物 / 鱼，冬天顺带扣木材。
 * `share` 是这一轮每人吃几份（整餐 1，按小时结算是 1/12 或冬天 1/8）；
 * `fuelShare` 是冬天每人烧几份（每人 6 小时 1 点是 1/6），不传默认同 `share`。
 * 每抽完一个人就扣一份，后面的人按新的余量算权重。
 */
export function consumeCycle(
  stock: ResourceStock,
  people: number,
  winter: boolean,
  rng: () => number,
  share = 1,
  fuelShare = share,
): MealResult {
  let next = stock
  let food = 0
  let fish = 0
  let wood = 0
  let unfed = 0
  let cold = 0
  const count = Math.max(0, Math.floor(people))
  const portion = Math.max(0, share)
  const fuelPortion = Math.max(0, fuelShare)

  for (let index = 0; index < count; index++) {
    let needed = portion
    const kind = pickMealKind(next, rng())
    if (kind !== null) {
      const first = Math.min(needed, next[kind])
      if (first > 0) {
        next = { ...next, [kind]: next[kind] - first }
        if (kind === 'food') food += first
        else fish += first
        needed -= first
      }
      if (needed > 0) {
        const other = kind === 'food' ? 'fish' : 'food'
        const second = Math.min(needed, next[other])
        if (second > 0) {
          next = { ...next, [other]: next[other] - second }
          if (other === 'food') food += second
          else fish += second
          needed -= second
        }
      }
    }
    if (needed > 0) unfed += needed

    if (winter) {
      let fuel = fuelPortion
      if (next.wood > 0) {
        const burned = Math.min(fuel, next.wood)
        next = { ...next, wood: next.wood - burned }
        wood += burned
        fuel -= burned
      }
      if (fuel > 0) cold += fuel
    }
  }

  return { stock: next, tally: { food, fish, wood, unfed, cold } }
}

/**
 * n 座建成建筑一天的维护费：木头 `n` 点、石头 `n/2` 向上取整（不算 0.5）。
 * 只数已经建成的（含营地），工地不算。
 */
export function upkeepCostOf(buildings: number): Pick<ResourceStock, 'wood' | 'stone'> {
  const count = Math.max(0, Math.floor(buildings))
  return { wood: count, stone: Math.ceil(count / 2) }
}
