/**
 * 游戏时间：现实 1 秒 = 游戏 20 分钟（1×）；这里只做换算与读数。
 *
 * 时钟按 10 游戏分钟整点展示 —— 1× 下每半秒跳一格。
 * 流速 / 一天多长 / 一季几天 / 开局钟点的数值在 `core/balance.ts`。
 */
import {
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  GAME_SECONDS_PER_REAL_SECOND,
} from '@src/game/core/balance'
import { SEASON_ORDER, type SeasonKind } from '@src/game/core/season'

/** 时钟展示步长：10 分钟 */
export const CLOCK_STEP_SECONDS = 10 * 60

/** 某年某季某日某点的游戏总秒数 */
export function gameSecondsOf(
  year: number,
  season: SeasonKind,
  day: number,
  hour: number,
): number {
  const dayIndex =
    (year - 1) * SEASON_ORDER.length * DAYS_PER_SEASON +
    SEASON_ORDER.indexOf(season) * DAYS_PER_SEASON +
    (day - 1)
  return dayIndex * DAY_GAME_SECONDS + hour * 3600
}

/** 倍率：0 = 暂停，1× / 2× */
export type GameSpeed = 0 | 1 | 2

export const DEFAULT_SPEED: GameSpeed = 1

/** 界面上可选的速度档（暂停按钮单独一颗） */
export const GAME_SPEEDS = [1, 2] as const satisfies readonly GameSpeed[]

/** 场景动画时钟倍率：按现实 1 秒对应的 10 分钟格数折算 */
export function sceneClockRateOf(speed: GameSpeed): number {
  return (GAME_SECONDS_PER_REAL_SECOND / CLOCK_STEP_SECONDS) * speed
}

/** 时钟读数：0–23 时、0–50 分（10 分钟整点） */
export interface GameClock {
  readonly hours: number
  readonly minutes: number
}

/** 日历读数：哪一季 / 这一季第几天 / 第几年 */
export interface GameCalendar {
  readonly season: SeasonKind
  /** 这一季的第几天，1 起 */
  readonly day: number
  /** 第几年，1 起 */
  readonly year: number
}

/** 按倍率把游戏时间推进一段现实时长；暂停或非法时长原样返回 */
export function advanceGameSeconds(
  totalGameSeconds: number,
  realSeconds: number,
  speed: GameSpeed,
): number {
  if (!Number.isFinite(realSeconds) || realSeconds <= 0 || speed === 0) return totalGameSeconds
  return totalGameSeconds + realSeconds * GAME_SECONDS_PER_REAL_SECOND * speed
}

/** 游戏总秒数 → 日历读数：5 天一季、四季一年；非法值按开局读（春季 D1 / Y1） */
export function calendarAt(totalGameSeconds: number): GameCalendar {
  const seconds = Number.isFinite(totalGameSeconds) && totalGameSeconds > 0 ? totalGameSeconds : 0
  const dayIndex = Math.floor(seconds / DAY_GAME_SECONDS)
  const seasonIndex = Math.floor(dayIndex / DAYS_PER_SEASON) % SEASON_ORDER.length
  return {
    season: SEASON_ORDER[seasonIndex]!,
    day: (dayIndex % DAYS_PER_SEASON) + 1,
    year: Math.floor(dayIndex / (DAYS_PER_SEASON * SEASON_ORDER.length)) + 1,
  }
}

/** 一天里的工作时段：`start` 点起、`end` 点止（`end` 不含） */
export interface WorkHours {
  readonly start: number
  readonly end: number
}

/**
 * 从 `from` 到 `to` 里落进工作时段的秒数：按天切段各算各的，跨天自动接下一天。
 * `to <= from` 回 0。
 */
export function workSecondsBetween(
  from: number,
  to: number,
  workHours: WorkHours,
): number {
  if (!(to > from)) return 0
  const dayStart = workHours.start * 3600
  const dayEnd = workHours.end * 3600
  let seconds = 0
  for (let day = Math.floor(from / DAY_GAME_SECONDS); day <= Math.floor((to - 1) / DAY_GAME_SECONDS); day++) {
    const start = Math.max(from, day * DAY_GAME_SECONDS + dayStart)
    const end = Math.min(to, day * DAY_GAME_SECONDS + dayEnd)
    if (end > start) seconds += end - start
  }
  return seconds
}

/** 游戏总秒数 → 当天的时钟读数（向下取到 10 分钟），跨天自动回绕 */
export function clockAt(totalGameSeconds: number): GameClock {
  const seconds = Number.isFinite(totalGameSeconds) ? totalGameSeconds : 0
  const secondsOfDay = ((seconds % DAY_GAME_SECONDS) + DAY_GAME_SECONDS) % DAY_GAME_SECONDS
  const clockSeconds = Math.floor(secondsOfDay / CLOCK_STEP_SECONDS) * CLOCK_STEP_SECONDS
  return {
    hours: Math.floor(clockSeconds / 3600),
    minutes: (clockSeconds % 3600) / 60,
  }
}
