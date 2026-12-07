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
  winterDaysLeftAt,
  workSecondsBetween,
} from '@src/game/core/gameTime'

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
  it('过冬还剩几天：不在冬天按整冬 5 天，冬天按含今天的剩余天数', () => {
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

  it('festivalAt：夏 / 秋随机那一季的 D4 18:00，截止是同天 0 点；不同种子两季、两名都见', () => {
    const seed = 12
    const at = festivalAt(1, seed)
    const seeds = Array.from({ length: 24 }, (_, index) => index + 1)
    return expect({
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
  })

  it('nextFestivalAt：开席前沿用今天这一场，到次日 18:00 还是它，再往后翻下一年；marketRateAt 只在节日当天 ×1.5', () => {
    const seed = 12
    const at = festivalAt(1, seed)
    const other = festivalSeasonOfYear(1, seed) === 'summer' ? 'autumn' : 'summer'
    return expect({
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
  })
})
