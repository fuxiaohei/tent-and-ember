/**
 * 心情：基准线、每小时步进与档位的纯规则。
 *
 * 基准线随特质与对口现算：吃饱穿暖的小时向它走，缺额的小时往下掉。
 * 「想走」是谷底档名的描述，没有离乡行为；档位与头顶提示同走 ≤ `MOOD_LOW` 这条线。
 *
 * 只产数据，不依赖 three / DOM。
 */
import {
  MOOD_BASE,
  MOOD_DROP,
  MOOD_JITTER,
  MOOD_LOW,
  MOOD_MATCH_BONUS,
  MOOD_RECOVER_DOWN,
  MOOD_RECOVER_UP,
  TRAIT_SPECS,
} from '@src/game/core/balance'
import type { PlaceableBuilding } from '@src/game/core/construction'
import { mixSeed, hashUnit } from '@src/game/core/random'
import { traitMatches, traitOf, type Villager } from '@src/game/core/villagers'

/** 心情抖动摇取的盐：与特质 / 吃饭的随机域分开 */
const MOOD_JITTER_SALT = 7331

/** 心情四档：开心 ≥ 75 / 平稳 40 ≤ mood < 75 / 低落 20 < mood < 40 / 想走 ≤ 20 */
export type MoodBand = 'cheerful' | 'steady' | 'low' | 'leaving'

export function moodBandOf(mood: number): MoodBand {
  if (mood >= 75) return 'cheerful'
  if (mood >= 40) return 'steady'
  if (mood > MOOD_LOW) return 'low'
  return 'leaving'
}

/** 基准线：特质的 `moodBase` + 对当前工作对口 +10；`building` 是工作地那座，闲人传 `null` */
export function moodBaseOf(villager: Villager, building: PlaceableBuilding | null): number {
  const trait = traitOf(villager.seed)
  const base = TRAIT_SPECS.find((spec) => spec.id === trait)?.moodBase ?? MOOD_BASE
  const matched = building !== null && traitMatches(trait, building)
  return Math.min(Math.max(base + (matched ? MOOD_MATCH_BONUS : 0), 0), 100)
}

/**
 * 一小时的心情步进：缺额按比例扣（没吃到与没烧到两项叠加），
 * 不缺的小时向基准线走（低于 +2、高于 −1），步进后叠 `jitter`（缺省 0），封顶 0 / 100。
 */
export function moodHourOf(
  mood: number,
  base: number,
  unfedRatio: number,
  coldRatio: number,
  jitter = 0,
): number {
  const step =
    unfedRatio > 0 || coldRatio > 0
      ? -MOOD_DROP * (unfedRatio + coldRatio)
      : mood < base
        ? MOOD_RECOVER_UP
        : mood > base
          ? -MOOD_RECOVER_DOWN
          : 0
  return Math.min(Math.max(mood + step + jitter, 0), 100)
}

/** 这一拍这个人的抖动：同拍同人同结果，幅度 ±`MOOD_JITTER` */
export function moodJitter(mapSeed: number, at: number, villagerId: number): number {
  return (hashUnit(mixSeed(mapSeed, at, villagerId), MOOD_JITTER_SALT) - 0.5) * 2 * MOOD_JITTER
}
