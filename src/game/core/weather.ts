/**
 * 天气档位：晴天、多云、雨、雪。
 *
 * 天气以「过程」滚动：换季那一拍重开过程，时长 0.5~2 游戏天均匀，
 * 切换落在不规则时刻；同局可复现，不入档，仍只是表现层。
 */
import { DAY_GAME_SECONDS, DAYS_PER_SEASON } from '@src/game/core/balance'
import { calendarAt, gameSecondsOf } from '@src/game/core/gameTime'
import { omenSeasonOf, type Omen } from '@src/game/core/omen'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { SEASON_ORDER, type SeasonKind } from '@src/game/core/season'

export const WEATHERS = ['sunny', 'cloudy', 'rain', 'snow'] as const

export type Weather = (typeof WEATHERS)[number]

/** 开局天气 */
export const DEFAULT_WEATHER: Weather = 'sunny'

/** 切天气的淡入 / 淡出时长（现实秒）：云影与降水共用 */
export const WEATHER_FADE_SECONDS = 1.6

/**
 * 云影的覆盖面积倍率：多云是基准。
 * 雨与雪影子整体放大后，盖住的地块比多云多两成（面积约 ×1.32，边长按开方放大）。
 */
export function cloudCoverageOf(weather: Weather): number {
  return weather === 'rain' || weather === 'snow' ? 1.32 : 1
}

// —— 天气过程 ——

/** 过程时长带（游戏天）：均匀摇 */
export const SPELL_DAYS_MIN = 0.5
export const SPELL_DAYS_MAX = 2
/** 摇号盐 */
export const SPELL_SALT = 9227

/**
 * 每季的基础配比（晴 / 多云 / 雨 / 雪，和 = 1）。
 * 硬常识：冬天不下雨（雨全并成雪），雪只在冬；年景里的倒春寒才把雪带进春。
 */
export const BASE_WEIGHTS: Record<SeasonKind, readonly [number, number, number, number]> = {
  spring: [0.45, 0.35, 0.2, 0],
  summer: [0.5, 0.3, 0.2, 0],
  autumn: [0.45, 0.35, 0.2, 0],
  winter: [0.45, 0.35, 0, 0.2],
}

/** 年景在自己那一季换上的配比（同序）：每条年景都有看得见的天气 */
export const OMEN_WEIGHTS: Record<Omen, readonly [number, number, number, number]> = {
  'cold-spring': [0.25, 0.35, 0.15, 0.25],
  'fish-boom': [0.25, 0.45, 0.3, 0],
  'fish-famine': [0.7, 0.25, 0.05, 0],
  'autumn-rain': [0.15, 0.3, 0.55, 0],
  'warm-winter': [0.65, 0.3, 0, 0.05],
  'harsh-winter': [0.2, 0.3, 0, 0.5],
}

/** 一个天气过程：起（含）到止（不含），换季那一拍必然换过程 */
export interface WeatherSpell {
  readonly weather: Weather
  readonly start: number
  readonly end: number
}

function pickWeather(weights: readonly number[], rng: () => number): Weather {
  const roll = rng()
  let acc = 0
  for (let index = 0; index < WEATHERS.length; index++) {
    acc += weights[index]!
    if (roll < acc) return WEATHERS[index]!
  }
  return 'sunny'
}

/**
 * 走过程序列定位时刻当前的天气过程：同种子同结果，不入档。
 * `omen` 传当年的年景，只在它那一季换配比。
 */
export function weatherAt(mapSeed: number, seconds: number, omen: Omen): WeatherSpell {
  const cal = calendarAt(seconds)
  const seasonIndex = SEASON_ORDER.indexOf(cal.season)
  const seasonStart = gameSecondsOf(cal.year, cal.season, 1, 0)
  const seasonEnd = seasonStart + DAYS_PER_SEASON * DAY_GAME_SECONDS
  const weights =
    omenSeasonOf(omen) === cal.season ? OMEN_WEIGHTS[omen] : BASE_WEIGHTS[cal.season]
  let start = seasonStart
  for (let index = 0; ; index++) {
    const rng = mulberry32(mixSeed(mapSeed, SPELL_SALT, cal.year, seasonIndex, index))
    const picked = pickWeather(weights, rng)
    // 开局那一拍固定晴天：新游戏从晴天起头，年景也不掀它
    const weather = cal.year === 1 && cal.season === 'spring' && index === 0 ? 'sunny' : picked
    const span = (SPELL_DAYS_MIN + rng() * (SPELL_DAYS_MAX - SPELL_DAYS_MIN)) * DAY_GAME_SECONDS
    const end = Math.min(start + span, seasonEnd)
    if (seconds < end) return { weather, start, end }
    start = end
  }
}
