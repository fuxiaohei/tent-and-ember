import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS, START_GAME_SECONDS } from '@src/game/core/balance'
import {
  advanceGameSeconds,
  calendarAt,
  clockAt,
  festivalAt,
  festivalDeadlineAt,
  festivalOf,
  festivalSeasonOfYear,
  gameSecondsOf,
  isWorkHour,
  marketRateAt,
  nextFestivalAt,
  sceneClockRateOf,
  winterDaysLeftAt,
  workSecondsBetween,
} from '@src/game/core/gameTime'

describe('游戏时间', () => {
  it('游戏时钟：按倍率推进并向下取到 10 分钟整点，跨天回绕', () => {
    expect(advanceGameSeconds(0, 1, 1)).toBe(1200)
    expect(advanceGameSeconds(0, 1, 2)).toBe(2400)
    expect([sceneClockRateOf(0), sceneClockRateOf(1), sceneClockRateOf(2)]).toEqual([0, 2, 4])
    expect(advanceGameSeconds(0, 0.5, 2)).toBe(1200)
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

  it('日历与过冬：5 天一季合法开局，冬季按含今天的剩余天数计', () => {
    expect(calendarAt(START_GAME_SECONDS)).toEqual({ season: 'spring', day: 1, year: 1 })
    // 第 5 天最后一秒还是春季 D5，跨过去才进夏季 D1
    expect(calendarAt(5 * DAY_GAME_SECONDS - 1)).toEqual({ season: 'spring', day: 5, year: 1 })
    expect(calendarAt(5 * DAY_GAME_SECONDS)).toEqual({ season: 'summer', day: 1, year: 1 })
    // 冬季最后一秒 → 第二年春季 D1
    expect(calendarAt(20 * DAY_GAME_SECONDS - 1)).toEqual({ season: 'winter', day: 5, year: 1 })
    expect(calendarAt(20 * DAY_GAME_SECONDS)).toEqual({ season: 'spring', day: 1, year: 2 })
    expect(calendarAt(Number.NaN)).toEqual({ season: 'spring', day: 1, year: 1 })
    expect(calendarAt(-1)).toEqual({ season: 'spring', day: 1, year: 1 })
    const day = DAY_GAME_SECONDS
    // 春 / 夏 / 秋的任何时刻都还没过冬
    expect([0, 4 * day, 10 * day, 14 * day + 3600].map(winterDaysLeftAt)).toEqual([5, 5, 5, 5])
    // 冬天第 1 / 3 / 5 天：含今天分别剩 5 / 3 / 1 天
    expect(winterDaysLeftAt(15 * day + START_GAME_SECONDS)).toBe(5)
    expect(winterDaysLeftAt(17 * day + START_GAME_SECONDS)).toBe(3)
    expect(winterDaysLeftAt(20 * day - 1)).toBe(1)
  })

  it('工作时段：08~18 与跨零点 20~4 的上班判定、时段内秒数都按每天两段算', () => {
    const day = { start: 8, end: 18 }
    expect([7.9, 8, 17.9, 18, 0].map((hours) => isWorkHour(hours, day))).toEqual([
      false,
      true,
      true,
      false,
      false,
    ])
    expect(workSecondsBetween(0, DAY_GAME_SECONDS, day)).toBe(10 * 3600)
    expect(workSecondsBetween(8 * 3600, 18 * 3600, day)).toBe(10 * 3600)

    // 夜班：20:00~次日 04:00，跨零点照样算
    const night = { start: 20, end: 4 }
    expect([19.9, 20, 3.9, 4, 12].map((hours) => isWorkHour(hours, night))).toEqual([
      false,
      true,
      true,
      false,
      false,
    ])
    expect(workSecondsBetween(0, DAY_GAME_SECONDS, night)).toBe(8 * 3600)
    // 19:00 → 次日 05:00 里只有 20~24 与 0~4 两段
    expect(workSecondsBetween(19 * 3600, 29 * 3600, night)).toBe(8 * 3600)
    // 起止相同 = 不工作；非法区间交回 0
    expect(isWorkHour(12, { start: 9, end: 9 })).toBe(false)
    expect(workSecondsBetween(0, DAY_GAME_SECONDS, { start: 9, end: 9 })).toBe(0)
    expect(workSecondsBetween(10, 10, day)).toBe(0)
    expect(workSecondsBetween(20, 10, day)).toBe(0)
  })

  it('节庆时刻：夏 / 秋 D4 18:00 开席、截止同日 0 点，次日 18:00 前沿用当季、之后翻年，市价仅节日当天 ×1.5', () => {
    {
      const seed = 12
      const at = festivalAt(1, seed)
      const seeds = Array.from({ length: 24 }, (_, index) => index + 1)
      expect({
        calendar: calendarAt(at),
        clock: clockAt(at),
        deadline: {
          calendar: calendarAt(festivalDeadlineAt(1, seed)),
          clock: clockAt(festivalDeadlineAt(1, seed)),
        },
        seasons: [...new Set(seeds.map((each) => festivalSeasonOfYear(1, each)))].sort(),
        names: [...new Set(seeds.map((each) => festivalOf(1, each)))].sort(),
      }).toEqual({
        calendar: { year: 1, season: festivalSeasonOfYear(1, seed), day: 4 },
        clock: { hours: 18, minutes: 0 },
        deadline: {
          calendar: { year: 1, season: festivalSeasonOfYear(1, seed), day: 4 },
          clock: { hours: 0, minutes: 0 },
        },
        seasons: ['autumn', 'summer'],
        names: ['harvest', 'lake'],
      })
    }
    {
      const seed = 12
      const at = festivalAt(1, seed)
      const other = festivalSeasonOfYear(1, seed) === 'summer' ? 'autumn' : 'summer'
      expect({
        before: nextFestivalAt(at - 3600, seed),
        onDay: nextFestivalAt(at + DAY_GAME_SECONDS - 1, seed),
        after: nextFestivalAt(at + DAY_GAME_SECONDS, seed),
        marketOn: marketRateAt(at, seed),
        marketOtherSeason: marketRateAt(gameSecondsOf(1, other, 4, 8), seed),
        marketDayBefore: marketRateAt(at - DAY_GAME_SECONDS, seed),
      }).toEqual({
        before: at,
        onDay: at,
        after: festivalAt(2, seed),
        marketOn: 1.5,
        marketOtherSeason: 1,
        marketDayBefore: 1,
      })
    }
  })

})
