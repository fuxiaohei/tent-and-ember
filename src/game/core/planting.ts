/**
 * 植树：幼林多久长成、冬天怎么停、补种挑哪一格。
 *
 * 生长期 = 一年里除冬天之外的日子；两套计时（下一格 / 每格成熟）都只在这个时段里走。
 * 只产出数据，不依赖 three / DOM。
 */
import {
  DAYS_PER_SEASON,
  DAY_GAME_SECONDS,
  PLANTING_DENSE_GAME_DAYS,
  PLANTING_INTERVAL_GAME_DAYS,
  PLANTING_SPARSE_GAME_DAYS,
} from '@src/game/core/balance'
import { calendarAt } from '@src/game/core/gameTime'
import type { TreeCover } from '@src/game/core/hex/trees'
import { isFrozenSeason } from '@src/game/core/season'

/** 每 5 个生长期日开一格新幼林 */
export const PLANTING_INTERVAL_SECONDS = PLANTING_INTERVAL_GAME_DAYS * DAY_GAME_SECONDS

/** 这一格从种下到能砍要多少生长期秒：疏林 8 天、密林 12 天 */
export function plantingMatureSeconds(cover: TreeCover): number {
  const days = cover === 'dense' ? PLANTING_DENSE_GAME_DAYS : PLANTING_SPARSE_GAME_DAYS
  return days * DAY_GAME_SECONDS
}

/** 下一次换季的绝对游戏秒 */
function nextSeasonSwitch(seconds: number): number {
  const season = DAYS_PER_SEASON * DAY_GAME_SECONDS
  return (Math.floor(seconds / season) + 1) * season
}

/** `from → to` 里能生长的游戏秒：冬天那几段不算 */
export function growableSecondsBetween(from: number, to: number): number {
  if (!(to > from)) return 0
  let cursor = from
  let seconds = 0
  while (cursor < to) {
    const end = Math.min(to, nextSeasonSwitch(cursor))
    if (!isFrozenSeason(calendarAt(cursor).season)) seconds += end - cursor
    cursor = end
  }
  return seconds
}

/** 选格权重：地形概率 × 1/距离 —— 越近越常被选中，但不是固定最近那格 */
export function plantingWeightOf(chance: number, distance: number): number {
  return distance > 0 ? Math.max(0, chance) / distance : 0
}

/** 按权重挑一格；`roll` 是 [0, 1) 的随机数，空表或权重全 0 返回 `null` */
export function pickWeighted<T>(
  cells: readonly T[],
  weightOf: (cell: T) => number,
  roll: number,
): T | null {
  let total = 0
  for (const cell of cells) total += Math.max(0, weightOf(cell))
  if (!(total > 0)) return null
  let cursor = roll * total
  for (const cell of cells) {
    const weight = Math.max(0, weightOf(cell))
    if (weight <= 0) continue
    if (cursor < weight) return cell
    cursor -= weight
  }
  return cells[cells.length - 1] ?? null
}
