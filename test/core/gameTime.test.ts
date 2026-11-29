import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS, START_GAME_SECONDS } from '@src/game/core/balance'
import { advanceGameSeconds, calendarAt, clockAt } from '@src/game/core/gameTime'

describe('游戏时间', () => {
  it('1× 现实 1 秒推进 10 游戏分钟，2× / 4× 按倍率翻倍', () => {
    expect(advanceGameSeconds(0, 1, 1)).toBe(600)
    expect(advanceGameSeconds(0, 1, 2)).toBe(1200)
    expect(advanceGameSeconds(0, 0.5, 4)).toBe(1200)
    expect(advanceGameSeconds(123, 0, 1)).toBe(123)
    expect(advanceGameSeconds(123, -1, 4)).toBe(123)
    expect(advanceGameSeconds(123, Number.NaN, 2)).toBe(123)
    // 0 = 暂停
    expect(advanceGameSeconds(123, 1, 0)).toBe(123)
  })

  it('时钟向下取到 10 分钟整点，跨天回绕', () => {
    expect(clockAt(8 * 3600)).toEqual({ hours: 8, minutes: 0 })
    expect(clockAt(8 * 3600 + 10 * 60 + 7)).toEqual({ hours: 8, minutes: 10 })
    expect(clockAt(11 * 3600 + 17 * 60)).toEqual({ hours: 11, minutes: 10 })
    expect(clockAt(24 * 3600 + 5 * 60)).toEqual({ hours: 0, minutes: 0 })
    // 负数也按一天回绕：23:59:59 读作 23:50
    expect(clockAt(-1)).toEqual({ hours: 23, minutes: 50 })
    expect(clockAt(Number.NaN)).toEqual({ hours: 0, minutes: 0 })
  })

  it('日历 5 天一季、四季一年：开局春季 D1 / Y1，非法值也按开局', () => {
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
})
