/**
 * 请愿的世界结算：提出节点、落空与实现、节奏与旧档。
 *
 * 心情快照夹在时刻前后各 1 分钟，避开按小时结算的消耗；
 * 心情带 ±3 的单拍摆动（回归 2 + 抖动 1），用带宽断言。
 */
import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  PETITION_FAIL_MOOD,
  PETITION_GAP_GAME_SECONDS,
  PETITION_MOOD,
  PETITION_XP,
} from '@src/game/core/balance'
import {
  festivalDeadlineAt,
  festivalSeasonOfYear,
  gameSecondsOf,
} from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { Petition } from '@src/game/core/petition'
import type { Villager } from '@src/game/core/villagers'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, placeCamp } from './harness'

/** 一局小镇：营地建成、AGE 按给的，时间停在开局日 08:00 */
function townAt(age: 1 | 2 = 1): GameWorld {
  const base = createGameWorld({
    frame: GRID_FRAME,
    seed: 77,
    startSeconds: gameSecondsOf(1, 'spring', 1, 8),
    resources: { ...EMPTY_RESOURCES, food: 100, wood: 100, coin: 30 },
  })
  placeCamp(base)
  const save = base.save()
  return createGameWorld({
    frame: GRID_FRAME,
    save: age === 2 ? { ...save, experience: { ...save.experience!, age: 2, value: 5 } } : save,
  })
}

/** 同一批人的逐人心情位移（按 id 配对） */
const moodShifts = (before: readonly Villager[], after: readonly Villager[]): number[] =>
  after.map((villager) => villager.mood - before.find((each) => each.id === villager.id)!.mood)

/** 首条的提出节点：营地建成（开局 08:20）次日 09:00 */
const FIRST_RAISED_AT = gameSecondsOf(1, 'spring', 2, 9)

describe('请愿的世界结算', () => {
  it('首条在营地建成次日 09:00 提出；同种子两次开局，人与愿望一样', () => {
    const world = townAt(1)
    advanceTo(world, FIRST_RAISED_AT - 60)
    const before = world.view().petition
    advanceTo(world, FIRST_RAISED_AT + 60)
    const wish = world.view().petition!
    const twin = townAt(1)
    advanceTo(twin, FIRST_RAISED_AT + 60)
    const twinWish = twin.view().petition!
    return expect({
      before,
      raisedAt: wish.raisedAt,
      active: wish.result,
      twin:
        wish.kind === twinWish.kind &&
        wish.building === twinWish.building &&
        wish.villagerId === twinWish.villagerId,
    }).toEqual({ before: null, raisedAt: FIRST_RAISED_AT, active: null, twin: true })
  })

  it('拖满 3 天落空：提的人心情 −10、报 fall；下一条在了结满 6 天后的节点提', () => {
    const world = townAt(1)
    advanceTo(world, FIRST_RAISED_AT + 60)
    const wish = world.view().petition!
    const due = wish.dueAt
    advanceTo(world, due - 60)
    const moods = world.view().villagers
    advanceTo(world, due + 60)
    const fall = world.view().petition!
    const after = world.view().villagers
    const shift = moodShifts(moods, after)
    const person = shift[after.findIndex((villager) => villager.id === wish.villagerId)]!
    const quiet = shift.every(
      (delta, index) => after[index]!.id === wish.villagerId || Math.abs(delta) <= 3,
    )
    // 了结在到期那一刻：满 6 天后的提出钟点就是第 11 天 09:00
    const next = due + PETITION_GAP_GAME_SECONDS
    advanceTo(world, next - 60)
    const idle = world.view().petition
    advanceTo(world, next + 60)
    return expect({
      fall: fall.result,
      person: Math.abs(person - PETITION_FAIL_MOOD) <= 3,
      others: quiet,
      idle: idle?.result ?? 'none',
      next: world.view().petition?.raisedAt ?? null,
    }).toEqual({
      fall: 'fall',
      person: true,
      others: true,
      idle: 'fall',
      next,
    })
  })

  it('实现愿望：全镇 +5、经验 +6、镇志 +1；名片「想要」随了结收起', () => {
    const world = townAt(1)
    const save = world.save()
    const raised: Petition = {
      kind: 'smoked-fish',
      villagerId: save.villagers[0]!.id,
      raisedAt: FIRST_RAISED_AT,
      dueAt: FIRST_RAISED_AT + 3 * DAY_GAME_SECONDS,
    }
    const crafted = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        // 有熏鱼存货、没勾进口粮：愿望成立，勾上就实现
        storage: { ...save.storage, camp: { ...save.storage.camp, 'smoked-fish': 10 } },
        petition: { current: raised, nextAt: null, last: null },
      },
    })
    crafted.input.selectVillager = raised.villagerId
    const wishBefore = crafted.view().selectedVillager?.wish ?? null
    advanceTo(crafted, FIRST_RAISED_AT + 60)
    const moods = crafted.view().villagers
    const exp = crafted.view().experience.value
    crafted.input.mealChoices = ['food', 'fish', 'smoked-fish']
    advanceTo(crafted, FIRST_RAISED_AT + 120)
    const shift = moodShifts(moods, crafted.view().villagers)
    return expect({
      wishBefore: wishBefore !== null,
      done: crafted.view().petition?.result ?? 'none',
      mood: shift.every((delta) => Math.abs(delta - PETITION_MOOD) <= 3),
      exp: crafted.view().experience.value - exp,
      petitions: crafted.save().chronicle!.petitions,
      wishAfter: crafted.view().selectedVillager?.wish ?? null,
    }).toEqual({
      wishBefore: true,
      done: 'done',
      mood: true,
      exp: PETITION_XP,
      petitions: 1,
      wishAfter: null,
    })
  })

  it('festival 愿望当场落空：没确认的截止一过就落空，不等 3 天到期', () => {
    const world = townAt(1)
    const save = world.save()
    // 愿望在节前两天提出（进池条件保证的窗口），到期在节后
    const raisedAt = gameSecondsOf(1, festivalSeasonOfYear(1, 77), 2, 9)
    const deadline = festivalDeadlineAt(1, 77)
    const raised: Petition = {
      kind: 'festival',
      villagerId: save.villagers[0]!.id,
      raisedAt,
      dueAt: raisedAt + 3 * DAY_GAME_SECONDS,
    }
    const crafted = createGameWorld({
      frame: GRID_FRAME,
      // 开局就落在截止前一刻：愿望的窗口里
      save: {
        ...save,
        seconds: deadline - 120,
        petition: { current: raised, nextAt: null, last: null },
      },
    })
        advanceTo(crafted, deadline - 60)
    const active = crafted.view().petition
    const moods = crafted.view().villagers
    advanceTo(crafted, deadline + 60)
    const shift = moodShifts(moods, crafted.view().villagers)
    return expect({
      active: active?.kind ?? 'none',
      fall: crafted.view().petition?.result ?? 'none',
      person: Math.abs(shift[0]! - PETITION_FAIL_MOOD) <= 3,
      // 当场落空早于 3 天到期
      early: deadline < raised.dueAt,
    }).toEqual({
      active: 'festival',
      fall: 'fall',
      person: true,
      early: true,
    })
  })

  it('跑满一年只提 2~3 条', () => {
    const world = townAt(1)
    const seasons = ['spring', 'summer', 'autumn', 'winter'] as const
    const raised = new Set<number>()
    for (const season of seasons) {
      for (let day = 1; day <= 5; day++) {
        advanceTo(world, gameSecondsOf(1, season, day, 12))
        const wish = world.view().petition
        if (wish !== null && wish.result === null) raised.add(wish.raisedAt)
      }
    }
    return expect({ inRange: raised.size >= 2 && raised.size <= 3 }).toEqual({ inRange: true })
  })

  it('旧档没愿望照常开局：视图空、首条顺到下一个提出钟点', () => {
    const world = townAt(1)
    const { petition: _dropped, ...old } = world.save()
    const legacy = createGameWorld({ frame: GRID_FRAME, save: old })
    const empty = legacy.view().petition
    // 营地建成次日 09:00 已经过去：顺到下一个 09:00，不补提
    const next = gameSecondsOf(1, 'spring', 3, 9)
    advanceTo(legacy, next - 60)
    advanceTo(legacy, next + 60)
    return expect({
      empty,
      raisedAt: legacy.view().petition?.raisedAt ?? null,
    }).toEqual({ empty: null, raisedAt: next })
  })
})
