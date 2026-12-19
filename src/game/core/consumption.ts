/**
 * 消耗：人口按勾选的口粮吃饭、冬天烧柴；建筑日常维护按天吃木柴，AGE2 起加石头。
 *
 * 只产数据，不碰仓储；世界按这里算出的数量统一从营地与仓库扣。
 * 熏鱼 1 条折 `SMOKED_FISH_MEAL_VALUE` 份口粮：抽取权重与实际扣账都按这个价值。
 */
import {
  DAY_GAME_SECONDS,
  SMOKED_FISH_MEAL_VALUE,
  VILLAGER_FUEL_GAME_SECONDS,
  VILLAGER_MEAL_GAME_SECONDS,
  VILLAGER_WINTER_MEAL_GAME_SECONDS,
} from '@src/game/core/balance'
import type { ResourceStock } from '@src/game/core/resources'
import { mixSeed, mulberry32, shuffle } from '@src/game/core/random'

/** 食物 / 鱼按各自余量加权抽取的盐：换一档不会和别的随机域撞在一起 */
const CONSUMPTION_SEED_SALT = 8377
/** 「第几个人是哪个村民」的置换盐：与吃哪种的抽取分开 */
const PEOPLE_SEED_SALT = 5231

/** 能当口粮的三种货物：顺序就是面板里的行序与补着吃的顺序 */
export const MEAL_KINDS = ['food', 'fish', 'smoked-fish'] as const

export type MealKind = (typeof MEAL_KINDS)[number]

/** 一份口粮值多少：食物 / 鱼 1，熏鱼按 3 份算 */
export const MEAL_VALUE: Record<MealKind, number> = {
  food: 1,
  fish: 1,
  'smoked-fish': SMOKED_FISH_MEAL_VALUE,
}

/** 默认只吃食物与鱼：熏鱼留给商队 */
export const DEFAULT_MEAL_KINDS: readonly MealKind[] = ['food', 'fish']

/** 一餐的消耗与缺口 */
export interface MealTally {
  readonly food: number
  readonly fish: number
  /** 实际吃掉的熏鱼条数（可以带小数） */
  readonly smokedFish: number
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
  smokedFish: 0,
  wood: 0,
  unfed: 0,
  cold: 0,
}

export interface MealResult {
  readonly stock: ResourceStock
  readonly tally: MealTally
  /** 按人头逐个记的缺额：合计恒等于 tally 的 `unfed` / `cold` */
  readonly people: readonly PersonMiss[]
}

/** 一顿里一个人的缺额：没吃到的份额 / 没烧到的柴 */
export interface PersonMiss {
  readonly unfed: number
  readonly cold: number
}

/** 收成合法集合：只留口粮、去重、按 `MEAL_KINDS` 序；空 / 缺省 / 全非法按默认（至少一种） */
export function normalizeMealChoices(choices?: readonly MealKind[]): readonly MealKind[] {
  if (choices === undefined) return DEFAULT_MEAL_KINDS
  const kept = MEAL_KINDS.filter((kind) => choices.includes(kind))
  return kept.length > 0 ? kept : DEFAULT_MEAL_KINDS
}

/** 开 / 关一种口粮；关最后一种原样交回（至少留一种） */
export function toggleMealChoice(
  choices: readonly MealKind[],
  kind: MealKind,
): readonly MealKind[] {
  const on = choices.includes(kind)
  if (on && choices.length === 1) return choices
  return normalizeMealChoices(on ? choices.filter((each) => each !== kind) : [...choices, kind])
}

/**
 * 按勾选种类的价值抽这一餐吃哪种：权重是 `stock[kind] * MEAL_VALUE[kind]`，
 * 没勾 / 没货的权重自然是 0；全都抽不出返回 `null`。
 */
export function pickMealKind(
  stock: ResourceStock,
  roll: number,
  choices: readonly MealKind[] = MEAL_KINDS,
): MealKind | null {
  let total = 0
  for (const kind of choices) total += stock[kind] * MEAL_VALUE[kind]
  if (!(total > 0)) return null
  let point = roll * total
  for (const kind of choices) {
    const value = stock[kind] * MEAL_VALUE[kind]
    if (point < value) return kind
    point -= value
  }
  return choices[choices.length - 1] ?? null
}

/** 某一餐的随机序列：同一局、同一餐永远一样，方便回放与测试 */
export function mealRng(mapSeed: number, mealIndex: number): () => number {
  return mulberry32(mixSeed(mapSeed, mealIndex, CONSUMPTION_SEED_SALT))
}

/** 第几个人是哪个村民：另一条随机序列摇的置换，同餐同结果 */
export function mealPeopleOf(
  mapSeed: number,
  mealIndex: number,
  ids: readonly number[],
): readonly number[] {
  return shuffle(ids, mulberry32(mixSeed(mapSeed, mealIndex, PEOPLE_SEED_SALT)))
}

/**
 * 跑一顿饭：按人头依次抽勾选的口粮，冬天顺带扣木材。
 * `share` 是这一轮每人吃几份（整餐 1，按小时结算是平时 1/12、冬天 1/2）；
 * `fuelShare` 是这一轮每人烧几份（每人 8 小时 1 点，按小时结算就是 1/8），不传默认同 `share`；
 * `fuelRate` 是柴火倍率（年景，缺省 1），只乘柴火不动口粮。
 * 每抽完一个人就扣一份，后面的人按新的余量算权重；抽中的不够一份就吃光它，
 * 剩下的份数按 `MEAL_KINDS` 序找其余勾选的种类补，都没了记 `unfed`。
 */
export function consumeCycle(
  stock: ResourceStock,
  people: number,
  winter: boolean,
  rng: () => number,
  share = 1,
  fuelShare = share,
  choices: readonly MealKind[] = MEAL_KINDS,
  fuelRate = 1,
): MealResult {
  let next = stock
  let food = 0
  let fish = 0
  let smokedFish = 0
  let wood = 0
  let unfed = 0
  let cold = 0
  const misses: PersonMiss[] = []
  const count = Math.max(0, Math.floor(people))
  const portion = Math.max(0, share)
  const fuelPortion = Math.max(0, fuelShare) * fuelRate

  /** 从一种口粮里吃掉尽量多的份数：交回还缺多少份 */
  const eatFrom = (kind: MealKind, needed: number): number => {
    const value = MEAL_VALUE[kind]
    const take = Math.min(needed, next[kind] * value)
    if (take <= 0) return needed
    next = { ...next, [kind]: next[kind] - take / value }
    if (kind === 'food') food += take
    else if (kind === 'fish') fish += take
    else smokedFish += take / value
    return needed - take
  }

  for (let index = 0; index < count; index++) {
    let needed = portion
    const picked = pickMealKind(next, rng(), choices)
    if (picked !== null) {
      needed = eatFrom(picked, needed)
      for (const kind of choices) {
        if (needed <= 0) break
        if (kind === picked) continue
        needed = eatFrom(kind, needed)
      }
    }
    if (needed > 0) unfed += needed

    let missedCold = 0
    if (winter) {
      let fuel = fuelPortion
      if (next.wood > 0) {
        const burned = Math.min(fuel, next.wood)
        next = { ...next, wood: next.wood - burned }
        wood += burned
        fuel -= burned
      }
      if (fuel > 0) cold += fuel
      missedCold = fuel
    }
    misses.push({ unfed: Math.max(needed, 0), cold: missedCold })
  }

  return { stock: next, tally: { food, fish, smokedFish, wood, unfed, cold }, people: misses }
}

/**
 * n 座建成建筑一天的维护费：木头 `n` 点、石头 `n/2` 向上取整（不算 0.5）。
 * AGE1 只收木头，AGE2 起加石头。只数已经建成的（含营地），工地不算。
 */
export function upkeepCostOf(
  buildings: number,
  age: number,
): Pick<ResourceStock, 'wood' | 'stone'> {
  const count = Math.max(0, Math.floor(buildings))
  return { wood: count, stone: age >= 2 ? Math.ceil(count / 2) : 0 }
}

/** 一整天的消耗：口粮按「份」算（1 份 = 1 食物 / 1 鱼），木含维护与冬季柴火 */
export interface DailyConsumption {
  readonly meals: number
  readonly wood: number
  readonly stone: number
}

/**
 * 当前季节一整天的消耗：口粮按人头摊（平时 12h 一份、冬天 8h 一份），
 * 木 = 维护 + 冬季柴火（每人 8h 一点，`fuelRate` 是年景柴火倍率），石 = 维护（AGE2 起）。
 * 人数 / 建筑数先向下取整。
 */
export function dailyConsumptionOf(
  people: number,
  buildings: number,
  winter: boolean,
  age: number,
  fuelRate = 1,
): DailyConsumption {
  const count = Math.max(0, Math.floor(people))
  const upkeep = upkeepCostOf(buildings, age)
  const mealSeconds = winter ? VILLAGER_WINTER_MEAL_GAME_SECONDS : VILLAGER_MEAL_GAME_SECONDS
  const meals = count * (DAY_GAME_SECONDS / mealSeconds)
  const fuel = winter ? count * (DAY_GAME_SECONDS / VILLAGER_FUEL_GAME_SECONDS) * fuelRate : 0
  return { meals, wood: upkeep.wood + fuel, stone: upkeep.stone }
}

/** 过冬总量：`days` 天都按冬季速率算，0 天全 0 */
export function winterConsumptionOf(
  people: number,
  buildings: number,
  days: number,
  age: number,
  fuelRate = 1,
): DailyConsumption {
  const daily = dailyConsumptionOf(people, buildings, true, age, fuelRate)
  const span = Math.max(0, Math.floor(days))
  return { meals: daily.meals * span, wood: daily.wood * span, stone: daily.stone * span }
}
