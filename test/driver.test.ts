import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS, SNOW_MAX, START_GAME_SECONDS } from '@src/game/core/balance'
import { createLiteDriver, type LiteEvent } from '@src/game/driver'

/** 一游戏小时 = 3 现实秒（1×） */
const REAL_SECONDS_PER_GAME_HOUR = 3

function driverOf() {
  const events: LiteEvent[] = []
  const driver = createLiteDriver({ seed: 7, onEvent: (event) => events.push(event) })
  return { driver, events }
}

describe('lite 驱动', () => {
  it('倍率推进游戏秒：暂停不动，1× / 2× 按倍数走', () => {
    const { driver } = driverOf()
    const start = driver.view().seconds

    driver.setSpeed(0)
    driver.step(10)
    expect(driver.view().seconds).toBe(start)

    driver.setSpeed(1)
    driver.step(2)
    expect(driver.view().seconds).toBe(start + 2 * 20 * 60)

    driver.togglePause()
    driver.step(2)
    expect(driver.view().seconds).toBe(start + 2 * 20 * 60)
    driver.togglePause()
    driver.step(1)
    expect(driver.view().seconds).toBe(start + 3 * 20 * 60)
  })

  it('跳季落到那一季的 D1 8:00，季节跟着日历走', () => {
    const { driver } = driverOf()
    driver.setSeason('winter')
    const view = driver.view()
    expect({ season: view.calendar.season, day: view.calendar.day, hour: view.clock.hours }).toEqual({
      season: 'winter',
      day: 1,
      hour: 8,
    })
    // 一个冬天走完翻到第二年春天
    driver.setSpeed(1)
    driver.step((5 * DAY_GAME_SECONDS - (view.seconds % DAY_GAME_SECONDS)) / (20 * 60))
    expect(driver.view().calendar).toEqual({ season: 'spring', day: 1, year: 2 })
  })

  it('雪量按游戏整点步进：下雪积到封顶，雪停就化', () => {
    const { driver } = driverOf()
    expect(driver.view().snow.level).toBe(0)

    driver.setWeather('snow')
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 5)
    expect(driver.view().snow.level).toBeCloseTo(0.05, 5)

    // 积雪封顶：再多也停在 SNOW_MAX
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 100)
    expect(driver.view().snow.level).toBe(SNOW_MAX)

    driver.setWeather('sunny')
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 2)
    expect(driver.view().snow.level).toBeCloseTo(SNOW_MAX - 0.06, 5)
    // 雪不会越过零点变成负数
    driver.step(REAL_SECONDS_PER_GAME_HOUR * 100)
    expect(driver.view().snow.level).toBe(0)
  })

  it('点选格：换格选中并读到资源，同一格再点收起', () => {
    const { driver, events } = driverOf()
    const land = driver.view()
    expect(land.tile).toBeNull()

    const coord = { col: 5, row: 5 }
    driver.select(coord)
    const picked = driver.view().tile
    expect(picked?.coord).toEqual(coord)
    expect(picked?.resources).toBeDefined()
    expect(events.at(-1)).toEqual({ type: 'state-changed' })

    driver.select(coord)
    expect(driver.view().tile).toBeNull()

    driver.select(coord)
    driver.select({ col: 6, row: 5 })
    expect(driver.view().tile?.coord).toEqual({ col: 6, row: 5 })
  })

  it('开局就在 8:00 的春季 D1', () => {
    const { driver } = driverOf()
    const view = driver.view()
    expect(view.seconds).toBe(START_GAME_SECONDS)
    expect(view.season).toBe('spring')
    expect(view.weather).toBe('sunny')
  })
})
