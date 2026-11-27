/**
 * 游戏时间：现实 1 秒 = 游戏 10 分钟（1×）；这里只做换算与读数。
 *
 * 时钟按 10 游戏分钟整点展示 —— 1× 下正好每秒跳一格。
 */
import { SEASON_ORDER, type SeasonKind } from '@src/game/core/season'

export const GAME_SECONDS_PER_REAL_SECOND = 10 * 60

/** 一天的秒数：时钟读数按这个回绕 */
export const DAY_SECONDS = 24 * 3600

/** 开局时刻：08:00，进场就是白天 */
export const DEFAULT_START_SECONDS = 8 * 3600

/** 一季几天：日历按这个换季 */
export const DAYS_PER_SEASON = 5

/** 时钟展示步长：10 分钟 */
const CLOCK_STEP_SECONDS = 10 * 60

/** 倍率：0 = 暂停，1× / 2× / 4× */
export type GameSpeed = 0 | 1 | 2 | 4

export const DEFAULT_SPEED: GameSpeed = 1

/** 界面上可选的速度档（暂停按钮单独一颗） */
export const GAME_SPEEDS = [1, 2, 4] as const satisfies readonly GameSpeed[]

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
  const dayIndex = Math.floor(seconds / DAY_SECONDS)
  const seasonIndex = Math.floor(dayIndex / DAYS_PER_SEASON) % SEASON_ORDER.length
  return {
    season: SEASON_ORDER[seasonIndex]!,
    day: (dayIndex % DAYS_PER_SEASON) + 1,
    year: Math.floor(dayIndex / (DAYS_PER_SEASON * SEASON_ORDER.length)) + 1,
  }
}

/** 游戏总秒数 → 当天的时钟读数（向下取到 10 分钟），跨天自动回绕 */
export function clockAt(totalGameSeconds: number): GameClock {
  const seconds = Number.isFinite(totalGameSeconds) ? totalGameSeconds : 0
  const secondsOfDay = ((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS
  const clockSeconds = Math.floor(secondsOfDay / CLOCK_STEP_SECONDS) * CLOCK_STEP_SECONDS
  return {
    hours: Math.floor(clockSeconds / 3600),
    minutes: (clockSeconds % 3600) / 60,
  }
}
