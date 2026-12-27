import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  GAME_SECONDS_PER_REAL_SECOND,
  START_GAME_SECONDS,
} from '@src/game/core/balance'
import {
  advanceGameSeconds,
  calendarAt,
  clockAt,
  gameSecondsOf,
  sceneClockRateOf,
} from '@src/game/core/gameTime'

describe('游戏时间', () => {
  it('游戏时钟：按倍率推进并向下取到 10 分钟整点，跨天回绕', () => {
    expect(advanceGameSeconds(0, 1, 1)).toBe(GAME_SECONDS_PER_REAL_SECOND)
    expect(advanceGameSeconds(0, 1, 2)).toBe(GAME_SECONDS_PER_REAL_SECOND * 2)
    expect([sceneClockRateOf(0), sceneClockRateOf(1), sceneClockRateOf(2)]).toEqual([0, 2, 4])
    expect(advanceGameSeconds(0, 0.5, 2)).toBe(GAME_SECONDS_PER_REAL_SECOND)
    expect(advanceGameSeconds(123, 0, 1)).toBe(123)
    expect(advanceGameSeconds(123, -1, 2)).toBe(123)
    expect(advanceGameSeconds(123, Number.NaN, 2)).toBe(123)
    // 0 = 暂停
    expect(advanceGameSeconds(123, 1, 0)).toBe(123)
    expect(clockAt(8 * 3600)).toEqual({ hours: 8, minutes: 0 })
    expect(clockAt(8 * 3600 + 10 * 60 + 7)).toEqual({ hours: 8, minutes: 10 })
    expect(clockAt(11 * 3600 + 17 * 60)).toEqual({ hours: 11, minutes: 10 })
    expect(clockAt(24 * 3600 + 5 * 60)).toEqual({ hours: 0, minutes: 0 })
    // 负数也按一天回绕：23:59:59 读作 23:50
    expect(clockAt(-1)).toEqual({ hours: 23, minutes: 50 })
    expect(clockAt(Number.NaN)).toEqual({ hours: 0, minutes: 0 })
  })

  it('日历：5 天一季合法开局，四季一年翻年', () => {
    expect(calendarAt(START_GAME_SECONDS)).toEqual({ season: 'spring', day: 1, year: 1 })
    // 第 5 天最后一秒还是春季 D5，跨过去才进夏季 D1
    expect(calendarAt(5 * DAY_GAME_SECONDS - 1)).toEqual({ season: 'spring', day: 5, year: 1 })
    expect(calendarAt(5 * DAY_GAME_SECONDS)).toEqual({ season: 'summer', day: 1, year: 1 })
    // 冬季最后一秒 → 第二年春季 D1
    expect(calendarAt(20 * DAY_GAME_SECONDS - 1)).toEqual({ season: 'winter', day: 5, year: 1 })
    expect(calendarAt(20 * DAY_GAME_SECONDS)).toEqual({ season: 'spring', day: 1, year: 2 })
    expect(calendarAt(Number.NaN)).toEqual({ season: 'spring', day: 1, year: 1 })
    expect(calendarAt(-1)).toEqual({ season: 'spring', day: 1, year: 1 })
  })

  it('某年某季某日某点换算回游戏总秒数，与日历互逆', () => {
    for (const year of [1, 2]) {
      for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
        for (const day of [1, 5]) {
          const seconds = gameSecondsOf(year, season, day, 8)
          expect(calendarAt(seconds)).toEqual({ season, day, year })
          expect(seconds % DAY_GAME_SECONDS).toBe(8 * 3600)
        }
      }
    }
  })
})
