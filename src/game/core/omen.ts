/**
 * 年景：一年一个，只在所属季生效。
 *
 * 纯数据与纯函数：按「地图种子 + 年」哈希摇，同局可复现，不入档。
 */
import { OMEN_FUEL_HARSH, OMEN_FUEL_WARM } from '@src/game/core/balance'
import { hashUnit } from '@src/game/core/random'
import type { SeasonKind } from '@src/game/core/season'

export type Omen =
  | 'cold-spring'
  | 'fish-boom'
  | 'fish-famine'
  | 'autumn-rain'
  | 'warm-winter'
  | 'harsh-winter'

/** 六种年景的摇号权重：冬季两种加倍（过冬是重点），合计 8 份 */
export const OMEN_WEIGHTS: readonly (readonly [Omen, number])[] = [
  ['cold-spring', 1],
  ['fish-boom', 1],
  ['fish-famine', 1],
  ['autumn-rain', 1],
  ['warm-winter', 2],
  ['harsh-winter', 2],
]

/** 摇号总份数 */
export const OMEN_TOTAL_WEIGHT = 8

/** 年景属于哪一季：只有那一季生效 */
export const OMEN_SEASONS: Record<Omen, SeasonKind> = {
  'cold-spring': 'spring',
  'fish-boom': 'summer',
  'fish-famine': 'summer',
  'autumn-rain': 'autumn',
  'warm-winter': 'winter',
  'harsh-winter': 'winter',
}

/** 摇号盐 */
export const OMEN_SALT = 7417

/** 某一年的年景：同局可复现，不入档 */
export function omenOf(mapSeed: number, year: number): Omen {
  const roll = hashUnit(mapSeed, OMEN_SALT + year) * OMEN_TOTAL_WEIGHT
  let acc = 0
  for (const [omen, weight] of OMEN_WEIGHTS) {
    acc += weight
    if (roll < acc) return omen
  }
  return 'harsh-winter'
}

/** 年景属于哪一季 */
export function omenSeasonOf(omen: Omen): SeasonKind {
  return OMEN_SEASONS[omen]
}

/** 年景的柴火乘数：暖冬 0.7 / 严冬 1.3，其余 1 */
export function fuelRateOf(omen: Omen): number {
  if (omen === 'warm-winter') return OMEN_FUEL_WARM
  if (omen === 'harsh-winter') return OMEN_FUEL_HARSH
  return 1
}
