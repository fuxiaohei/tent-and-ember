/**
 * 游戏时间：现实 1 秒 = 游戏 10 分钟（1×）；这里只做换算与读数。
 *
 * 时钟按 10 游戏分钟整点展示 —— 1× 下正好每秒跳一格。
 * 流速 / 一天多长 / 一季几天 / 开局钟点的数值在 `core/balance.ts`。
 */
import {
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  FESTIVAL_DAY,
  FESTIVAL_HOUR,
  FESTIVAL_MARKET_RATE,
  GAME_SECONDS_PER_REAL_SECOND,
  type WorkHours,
} from '@src/game/core/balance'
import { SEASON_ORDER, isFrozenSeason, type SeasonKind } from '@src/game/core/season'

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

/** 节庆 id：四季各一个 */
export type FestivalId = 'lantern' | 'lake' | 'harvest' | 'snow'

export const FESTIVALS: Record<SeasonKind, FestivalId> = {
  spring: 'lantern',
  summer: 'lake',
  autumn: 'harvest',
  winter: 'snow',
}

/** 这一季的节庆 id */
export function festivalOf(season: SeasonKind): FestivalId {
  return FESTIVALS[season]
}

/** 开席时刻：某年某季 D3 18:00 的游戏秒 */
export function festivalAt(year: number, season: SeasonKind): number {
  return gameSecondsOf(year, season, FESTIVAL_DAY, FESTIVAL_HOUR)
}

/** 当前或下一个节的开席时刻：今天是节就返回今天这一场 */
export function nextFestivalAt(seconds: number): number {
  const cal = calendarAt(seconds)
  const at = festivalAt(cal.year, cal.season)
  if (seconds < at + DAY_GAME_SECONDS) return at
  const index = SEASON_ORDER.indexOf(cal.season)
  const next = SEASON_ORDER[(index + 1) % SEASON_ORDER.length]!
  return festivalAt(next === 'spring' ? cal.year + 1 : cal.year, next)
}

/** 赶集加价：商队在场的节（春 / 夏 / 秋 D3）当天卖价 ×它；其余时候 1 */
export function marketRateAt(seconds: number): number {
  const cal = calendarAt(seconds)
  return cal.day === FESTIVAL_DAY && cal.season !== 'winter' ? FESTIVAL_MARKET_RATE : 1
}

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
  const dayIndex = Math.floor(seconds / DAY_GAME_SECONDS)
  const seasonIndex = Math.floor(dayIndex / DAYS_PER_SEASON) % SEASON_ORDER.length
  return {
    season: SEASON_ORDER[seasonIndex]!,
    day: (dayIndex % DAYS_PER_SEASON) + 1,
    year: Math.floor(dayIndex / (DAYS_PER_SEASON * SEASON_ORDER.length)) + 1,
  }
}

/** 从今天算起冬天还剩几天（含今天）：不在冬天按整整一冬 */
export function winterDaysLeftAt(totalGameSeconds: number): number {
  const calendar = calendarAt(totalGameSeconds)
  if (!isFrozenSeason(calendar.season)) return DAYS_PER_SEASON
  return DAYS_PER_SEASON - calendar.day + 1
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

/** `hours` 这一整点在不在工作时段里（区间左闭右开；`start > end` 跨零点） */
export function isWorkHour(hours: number, workHours: WorkHours): boolean {
  const { start, end } = workHours
  if (start === end) return false
  return start < end ? hours >= start && hours < end : hours >= start || hours < end
}

/** `from → to` 里落在工作时段内的游戏秒数：跨零点、跨天都按每天那几段累加 */
export function workSecondsBetween(from: number, to: number, workHours: WorkHours): number {
  if (!(to > from)) return 0
  const { start, end } = workHours
  if (start === end) return 0
  const spans: readonly (readonly [number, number])[] =
    start < end
      ? [[start * 3600, end * 3600]]
      : [[start * 3600, DAY_GAME_SECONDS], [0, end * 3600]]
  let seconds = 0
  const firstDay = Math.floor(from / DAY_GAME_SECONDS)
  const lastDay = Math.floor(to / DAY_GAME_SECONDS)
  for (let day = firstDay; day <= lastDay; day++) {
    const base = day * DAY_GAME_SECONDS
    for (const [spanStart, spanEnd] of spans) {
      const begin = Math.max(from, base + spanStart)
      const finish = Math.min(to, base + spanEnd)
      if (finish > begin) seconds += finish - begin
    }
  }
  return seconds
}
