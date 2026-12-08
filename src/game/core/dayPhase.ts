/**
 * 一天的四个时段：清晨 / 白天 / 黄昏 / 夜晚。
 *
 * 清晨与黄昏各 1 小时，白天与夜晚各 11 小时；边界都在整点 ——
 * 日出 06:00、日落 18:00，清晨是日出前那一小时，黄昏是日落后那一小时。
 * 结果只跟游戏总秒数有关，跨天自动回绕。
 */
import { DAY_GAME_SECONDS } from '@src/game/core/balance'

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night'

/** 取景用的代表时刻（当天秒数）：清晨 05:30 / 白天 12:00 / 黄昏 17:30 / 夜晚 22:00 */
export const PHASE_CLOCK_SECONDS: Readonly<Record<DayPhase, number>> = {
  dawn: 5.5 * 3600,
  day: 12 * 3600,
  dusk: 17.5 * 3600,
  night: 22 * 3600,
}

/** 时段 → 取景代表时刻 */
export function clockSecondsOfPhase(phase: DayPhase): number {
  return PHASE_CLOCK_SECONDS[phase]
}

/** 清晨 05:00 起，06:00 天亮 */
export const DAWN_START_SECONDS = 5 * 3600
/** 白天 06:00 起 */
export const DAY_START_SECONDS = 6 * 3600
/** 黄昏 17:00 起，18:00 入夜 */
export const DUSK_START_SECONDS = 17 * 3600
/** 夜晚 18:00 起 */
export const NIGHT_START_SECONDS = 18 * 3600

export interface DayMoment {
  readonly phase: DayPhase
  /** 清晨 / 黄昏内的进度 0→1；白天与夜晚固定为 0 */
  readonly progress: number
}

/** 游戏总秒数 → 当前时段与时段内进度；非法值按 0 点处理 */
export function dayPhaseAt(totalGameSeconds: number): DayMoment {
  const seconds = Number.isFinite(totalGameSeconds) ? totalGameSeconds : 0
  const ofDay = ((seconds % DAY_GAME_SECONDS) + DAY_GAME_SECONDS) % DAY_GAME_SECONDS
  if (ofDay < DAWN_START_SECONDS) return { phase: 'night', progress: 0 }
  if (ofDay < DAY_START_SECONDS) {
    return {
      phase: 'dawn',
      progress: (ofDay - DAWN_START_SECONDS) / (DAY_START_SECONDS - DAWN_START_SECONDS),
    }
  }
  if (ofDay < DUSK_START_SECONDS) return { phase: 'day', progress: 0 }
  if (ofDay < NIGHT_START_SECONDS) {
    return {
      phase: 'dusk',
      progress: (ofDay - DUSK_START_SECONDS) / (NIGHT_START_SECONDS - DUSK_START_SECONDS),
    }
  }
  return { phase: 'night', progress: 0 }
}
