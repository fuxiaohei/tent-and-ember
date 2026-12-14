import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  EXPERIENCE_AGE2_UNLOCK_CAP,
  EXPERIENCE_AGE3_UNLOCK_CAP,
  EXPERIENCE_AGE_START_MAX,
  EXPERIENCE_CAMP_GAIN,
  EXPERIENCE_DAILY_GAIN,
  EXPERIENCE_MAX,
  EXPERIENCE_STARVE_HOURS,
  EXPERIENCE_UPKEEP_HOURS,
  type TechId,
} from '@src/game/core/balance'
import type { BuildSite } from '@src/game/core/construction'
import {
  addExperience,
  age2Unlocks,
  age3Unlocks,
  clampExperience,
  experienceCapOf,
  experienceUnlocksOf,
  experienceViewOf,
  initialExperience,
  settleExperienceHour,
  upgradeExperience,
  type ExperienceState,
} from '@src/game/core/experience'
import type { TechState } from '@src/game/world/schema'

const CLEAN = { starved: false, upkeepShort: false, inhabited: true }
const STARVED = { starved: true, upkeepShort: false, inhabited: true }
const SHORT_UPKEEP = { starved: false, upkeepShort: true, inhabited: true }
const EMPTY_TOWN = { starved: false, upkeepShort: false, inhabited: false }

/** 某天某点的游戏秒：0 点起的第几天 + 几点 */
const hourAt = (hour: number, day = 0): number => day * DAY_GAME_SECONDS + hour * 3600

/** 开局时刻（08:00）：还没过任何结算点 */
const START = hourAt(8)

const seeded = (value: number): ExperienceState => ({ ...initialExperience(START), value })

/** 只看状态跑一小时的结算：变动队列另测；上限缺省是满格 */
const run = (
  state: ExperienceState,
  events: {
    readonly starved: boolean
    readonly upkeepShort: boolean
    readonly inhabited: boolean
  },
  at: number,
  cap: number = EXPERIENCE_MAX,
): ExperienceState => settleExperienceHour({ state, notices: [] }, events, at, cap).state

describe('经验规则', () => {
  it('平安日到凌晨 4 点发 +3，同一个结算点不重发；出过事的那天不发，标记在结算后清零', () => {
    let clean = run(initialExperience(START), CLEAN, hourAt(10))
    clean = run(clean, CLEAN, hourAt(4, 1))
    expect(clean.value).toBe(EXPERIENCE_DAILY_GAIN)
    expect(clean.incident).toBe(false)
    expect(clean.settledAt).toBe(hourAt(4, 1))
    // 同一结算点再结一次不再加
    expect(run(clean, CLEAN, hourAt(5, 1)).value).toBe(EXPERIENCE_DAILY_GAIN)

    let bad = run(initialExperience(START), STARVED, hourAt(10))
    expect(bad.incident).toBe(true)
    bad = run(bad, CLEAN, hourAt(4, 1))
    expect(bad.value).toBe(0)
    expect(bad.incident).toBe(false)

    // 凌晨 4 点那一小时先记事再发奖：03:00→04:00 断粮的话 +3 不发
    const atFour = run(initialExperience(START), STARVED, hourAt(4, 1))
    expect({ value: atFour.value, incident: atFour.incident }).toEqual({ value: 0, incident: false })
  })

  it('空镇不发平安日：没村民的日子不发 +3、结算点照常推进，进了人下一天照发', () => {
    let empty = run(initialExperience(START), EMPTY_TOWN, hourAt(10))
    empty = run(empty, EMPTY_TOWN, hourAt(4, 1))
    expect({ value: empty.value, settledAt: empty.settledAt }).toEqual({
      value: 0,
      settledAt: hourAt(4, 1),
    })
    expect(run(empty, CLEAN, hourAt(4, 2)).value).toBe(EXPERIENCE_DAILY_GAIN)
  })

  it('断粮每满 6 小时扣 1 并清零；夹着没事的小时不清计数，值 0 再扣停在 0', () => {
    let state = seeded(10)
    for (let hour = 1; hour <= EXPERIENCE_STARVE_HOURS; hour++) {
      state = run(state, STARVED, hourAt(4 + hour))
    }
    expect(state).toMatchObject({ value: 9, starveHours: 0 })

    // 五次断粮夹三次没事，再断一次：计数不清空，满 6 照样扣
    state = seeded(10)
    for (const events of [STARVED, STARVED, STARVED, STARVED, STARVED, CLEAN, CLEAN, CLEAN, STARVED]) {
      state = run(state, events, hourAt(1))
    }
    expect(state).toMatchObject({ value: 9, starveHours: 0 })

    state = initialExperience(START)
    for (let hour = 0; hour < EXPERIENCE_STARVE_HOURS * 2; hour++) {
      state = run(state, STARVED, hourAt(1))
    }
    expect(state.value).toBe(0)
  })

  it('维护欠费每满 12 小时扣 1 并清零；断粮与欠费同时跑各自计数、各自扣', () => {
    let state = seeded(10)
    for (let hour = 0; hour < EXPERIENCE_UPKEEP_HOURS; hour++) {
      state = run(state, SHORT_UPKEEP, hourAt(1))
    }
    expect(state).toMatchObject({ value: 9, upkeepHours: 0, starveHours: 0 })

    // 12 小时双事发：断粮扣两次（满 6、满 12 各一），欠费满 12 扣一次
    state = seeded(10)
    for (let hour = 0; hour < EXPERIENCE_UPKEEP_HOURS; hour++) {
      state = run(state, { starved: true, upkeepShort: true, inhabited: true }, hourAt(1))
    }
    expect(state).toMatchObject({ value: 7, starveHours: 0, upkeepHours: 0 })
  })

  it('涨到传入的上限就停、不攒：cap 40 时 +20 只到 40，日奖励也封在 40', () => {
    const capped = addExperience(seeded(30), 20, 40)
    expect(capped.value).toBe(40)
    let day = run({ ...seeded(39), incident: false }, CLEAN, hourAt(4, 1), 40)
    expect(day.value).toBe(40)
    day = addExperience(seeded(EXPERIENCE_MAX - 1), EXPERIENCE_CAMP_GAIN, EXPERIENCE_MAX)
    expect(day.value).toBe(EXPERIENCE_MAX)
  })

  it('上限跟着纪元与解锁项走：AGE I 恒 100；AGE II 从 20 起每项抬 20；AGE III 从 20 起每张常规科技抬 10 到 100；升级归零、age 进一位', () => {
    expect([0, 4].map((unlocks) => experienceCapOf(1, unlocks))).toEqual([
      EXPERIENCE_MAX,
      EXPERIENCE_MAX,
    ])
    expect([0, 1, 2, 3, 4, 9].map((unlocks) => experienceCapOf(2, unlocks))).toEqual([
      EXPERIENCE_AGE_START_MAX,
      EXPERIENCE_AGE_START_MAX + EXPERIENCE_AGE2_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 2 * EXPERIENCE_AGE2_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 3 * EXPERIENCE_AGE2_UNLOCK_CAP,
      EXPERIENCE_MAX,
      EXPERIENCE_MAX,
    ])
    const upgraded = upgradeExperience({ ...seeded(EXPERIENCE_MAX), age: 1 })
    expect(upgraded).toMatchObject({ value: 0, age: 2 })
    // 纪元不设终点：从 AGE II 再升一级就进下一个纪元
    expect(upgradeExperience({ ...seeded(EXPERIENCE_AGE_START_MAX), age: 2 })).toMatchObject({
      value: 0,
      age: 3,
    })
    // AGE II 什么都没解锁时封在 20
    expect(addExperience({ ...seeded(0), age: 2 }, 30, experienceCapOf(2, 0)).value).toBe(
      EXPERIENCE_AGE_START_MAX,
    )
    // AGE III 同样从 20 起，每张常规科技 +10，八张到 100，再多不涨
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((unlocks) => experienceCapOf(3, unlocks))).toEqual([
      EXPERIENCE_AGE_START_MAX,
      EXPERIENCE_AGE_START_MAX + EXPERIENCE_AGE3_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 2 * EXPERIENCE_AGE3_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 3 * EXPERIENCE_AGE3_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 4 * EXPERIENCE_AGE3_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 5 * EXPERIENCE_AGE3_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 6 * EXPERIENCE_AGE3_UNLOCK_CAP,
      EXPERIENCE_AGE_START_MAX + 7 * EXPERIENCE_AGE3_UNLOCK_CAP,
      EXPERIENCE_MAX,
      EXPERIENCE_MAX,
    ])
  })

  it('解锁项数：AGE II = 市场 + AGE II 三张科技；AGE III = 8 张常规科技（land1 不算、重复与未知 id 不算）；tech 为 null 不炸', () => {
    const market: BuildSite = {
      building: 'market',
      coord: { col: 0, row: 0 },
      startedAt: 0,
      workers: [],
      paused: false,
    }
    const owned = (ids: readonly TechId[]): TechState => ({ owned: ids, lastTaxAt: 0 })
    expect(age2Unlocks([], null)).toBe(0)
    expect(age2Unlocks([{ ...market, building: 'lumber-camp' }], owned(['tax']))).toBe(1)
    expect(age2Unlocks([market], owned(['tree-planting', 'corn', 'tax']))).toBe(4)
    expect(age3Unlocks(null)).toBe(0)
    expect(age3Unlocks(owned(['land1']))).toBe(0)
    expect(age3Unlocks(owned(['tree-planting', 'corn', 'tax']))).toBe(0)
    expect(
      age3Unlocks(
        owned([
          'cabbage-head',
          'wheat-ear',
          'stone-residence',
          'bricks',
          'dig-stone',
          'tool-forge',
          'machinery',
          'stone-roads',
          'land1',
          'bricks',
        ]),
      ),
    ).toBe(8)
    expect(experienceUnlocksOf(1, [market], owned(['tax']))).toBe(0)
    expect(experienceUnlocksOf(2, [market], owned(['tax']))).toBe(2)
    expect(experienceUnlocksOf(3, [market], owned(['land1', 'bricks']))).toBe(1)
  })

  it('clampExperience 把超上限值夹到 cap、不往回补数；视图读数也夹在 cap 内', () => {
    const high: ExperienceState = { ...seeded(90), age: 3 }
    const within: ExperienceState = { ...high, value: 10 }
    expect(clampExperience(high, 20)).toMatchObject({ value: 20, age: 3 })
    expect(clampExperience(within, 20)).toBe(within)
    expect(experienceViewOf(high, 0)).toMatchObject({ value: 20, cap: 20 })
  })

  it('开局第一个窗口也是一天：08:00 开局到次日 04:00 平安就 +3', () => {
    let state = initialExperience(START)
    state = run(state, CLEAN, hourAt(23))
    state = run(state, CLEAN, hourAt(4, 1))
    expect(state.value).toBe(EXPERIENCE_DAILY_GAIN)
    expect(experienceViewOf(state, 0)).toEqual({
      value: EXPERIENCE_DAILY_GAIN,
      cap: EXPERIENCE_MAX,
      max: EXPERIENCE_MAX,
      age: 1,
      notices: [],
    })
  })

  it('变动通知按发生顺序交回，量是实际生效值；同一小时断粮满 6 与欠费满 12 交回两条', () => {
    // 封顶：39 / 40 发 +3 只真涨 1，通知也只报 1
    const day = settleExperienceHour(
      { state: { ...seeded(39), incident: false }, notices: [] },
      CLEAN,
      hourAt(4, 1),
      40,
    )
    expect(day.notices.map((notice) => [notice.reason, notice.delta])).toEqual([['daily', 1]])

    // 同一小时断粮满 6 与欠费满 12：两条，按发生顺序、id 自增
    const both = settleExperienceHour(
      {
        state: {
          ...seeded(10),
          starveHours: EXPERIENCE_STARVE_HOURS - 1,
          upkeepHours: EXPERIENCE_UPKEEP_HOURS - 1,
        },
        notices: [],
      },
      { starved: true, upkeepShort: true, inhabited: true },
      hourAt(1),
      EXPERIENCE_MAX,
    )
    expect(both.notices.map((notice) => [notice.id, notice.reason, notice.delta])).toEqual([
      [1, 'starve', -1],
      [2, 'upkeep', -1],
    ])

    // 触底：值 0 再扣没真变，不报变动
    const floor = settleExperienceHour(
      { state: { ...seeded(0), starveHours: EXPERIENCE_STARVE_HOURS - 1 }, notices: [] },
      STARVED,
      hourAt(1),
      EXPERIENCE_MAX,
    )
    expect(floor.notices).toEqual([])
  })
})
