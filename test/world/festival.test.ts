/**
 * 年度节庆的世界结算：确认即扣、截止记不办、D4 开席、跨年作废。
 *
 * 心情快照都夹在时刻前后各 1 分钟，避开按小时结算的消耗；
 * 心情带 ±3 的单拍摆动（回归 2 + 微抖 1），用带宽断言。
 */
import { describe, expect, it } from 'vitest'
import {
  FESTIVAL_MOOD,
  FESTIVAL_MOOD_MISSED,
  FESTIVAL_XP,
  MILESTONE_SPECS,
} from '@src/game/core/balance'
import { festivalCostOf } from '@src/game/core/festival'
import { calendarAt, festivalDeadlineAt, festivalSeasonOfYear, gameSecondsOf } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { Villager } from '@src/game/core/villagers'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, placeCamp } from './harness'

/** 一局小镇：营地建成、AGE 按给的，时间停在节前一天 08:00（只跨一个日奖励，经验不会先灌到上限） */
function townAt(age: 1 | 2): GameWorld {
  const base = createGameWorld({
    frame: GRID_FRAME,
    seed: 77,
    startSeconds: gameSecondsOf(1, festivalSeasonOfYear(1, 77), 3, 8),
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

/** 节庆的截止与开席（seed 77、第 1 年这一局的节） */
const deadline = (): number => festivalDeadlineAt(1, 77)

describe('节庆的世界结算', () => {
  it('确认即扣：口粮与柴先营地后仓库、金币只出营地、人头按确认那刻', () => {
    const world = townAt(2)
    // 营地只剩 3 份口粮，仓库垫着口粮 / 柴 / 金币
    const save = world.save()
    const filled = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...save,
        storage: {
          ...save.storage,
          camp: { ...save.storage.camp, food: 3 },
          warehouses: [
            { coord: { col: 0, row: 0 }, stock: { ...EMPTY_RESOURCES, food: 50, wood: 50, coin: 50 } },
          ],
        },
      },
    })
    const people = filled.view().villagers.length
    const cost = festivalCostOf(people, 77, 1)
    const before = filled.save().storage
    filled.input.confirmFestival = true
    filled.tick()
    const after = filled.save().storage
    return expect({
      campFood: before.camp.food - after.camp.food,
      campWood: before.camp.wood - after.camp.wood,
      campCoin: before.camp.coin - after.camp.coin,
      warehouseFood: before.warehouses[0]!.stock.food - after.warehouses[0]!.stock.food,
      warehouseWood: after.warehouses[0]!.stock.wood,
      warehouseCoin: after.warehouses[0]!.stock.coin,
      confirmed: filled.view().festival.confirmed,
    }).toEqual({
      campFood: 3,
      campWood: cost.wood,
      campCoin: cost.coins,
      warehouseFood: cost.food - 3,
      warehouseWood: 50,
      warehouseCoin: 50,
      confirmed: true,
    })
  })

  it('不够确认不了、过截止确认不了；重复确认不重复扣', () => {
    // 差 1 个金币：确认当没点，账一个不动
    const poor = townAt(2)
    const poorSave = poor.save()
    const poorCost = festivalCostOf(poor.view().villagers.length, 77, 1)
    const poorShort = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...poorSave,
        storage: {
          ...poorSave.storage,
          camp: { ...poorSave.storage.camp, coin: poorCost.coins - 1 },
        },
      },
    })
    const poorBefore = poorShort.save().storage.camp
    poorShort.input.confirmFestival = true
    poorShort.tick()
    const poorAfter = poorShort.save().storage.camp
    // 过了截止再确认也当没点
    const late = townAt(2)
    advanceTo(late, deadline() + 60)
    const lateBefore = late.save().storage.camp
    late.input.confirmFestival = true
    late.tick()
    const lateAfter = late.save().storage.camp
    // 确认两次只扣一次
    const rich = townAt(2)
    const people = rich.view().villagers.length
    const richCost = festivalCostOf(people, 77, 1)
    const richBefore = rich.save().storage.camp
    rich.input.confirmFestival = true
    rich.tick()
    rich.input.confirmFestival = true
    rich.tick()
    const richAfter = rich.save().storage.camp
    return expect({
      poor: {
        confirmed: poorShort.view().festival.confirmed,
        food: poorBefore.food - poorAfter.food,
        coin: poorBefore.coin - poorAfter.coin,
      },
      late: { confirmed: late.view().festival.confirmed, food: lateBefore.food - lateAfter.food },
      once: {
        food: richBefore.food - richAfter.food,
        coin: richBefore.coin - richAfter.coin,
      },
      people,
    }).toEqual({
      poor: { confirmed: false, food: 0, coin: 0 },
      late: { confirmed: false, food: 0 },
      once: { food: richCost.food, coin: richCost.coins },
      people: 4,
    })
  })

  it('围欢只在节庆那天开席：别季的第 4 天不围欢', () => {
    // seed 77 第一年的节在夏；春天 D4 的晚上照样要安静
    const base = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: gameSecondsOf(1, 'spring', 4, 18),
      resources: { ...EMPTY_RESOURCES, food: 100, wood: 100, coin: 30 },
    })
    placeCamp(base)
    const save = base.save()
    const world = createGameWorld({
      frame: GRID_FRAME,
      save: { ...save, experience: { ...save.experience!, age: 2, value: 5 } },
    })
    world.input.confirmFestival = true
    world.tick()
    const springNight = world.view().festival.holding
    advanceTo(world, gameSecondsOf(1, 'summer', 4, 18))
    return expect({
      season: festivalSeasonOfYear(1, 77),
      springNight,
      onTheDay: world.view().festival.holding,
      result: world.view().festival.result,
    }).toEqual({ season: 'summer', springNight: false, onTheDay: true, result: 'grand' })
  })

  it('确认只管当年那场：跨年自动作废', () => {
    const world = townAt(2)
    world.input.confirmFestival = true
    world.tick()
    const confirmedYear1 = world.view().festival.confirmed
    advanceTo(world, gameSecondsOf(2, 'spring', 1, 8))
    return expect({
      confirmedYear1,
      confirmedYear2: world.view().festival.confirmed,
    }).toEqual({ confirmedYear1: true, confirmedYear2: false })
  })

  it('节刚过完也能提前确认下一场：窗口开着、记的是明年的 at', () => {
    const world = townAt(2)
    // 今年的节没办、走到年末最后一天：下一个节已经是明年的
    advanceTo(world, gameSecondsOf(1, 'winter', 5, 8))
    const at = world.view().festival.at
    const open = world.view().festival.open
    world.input.confirmFestival = true
    world.tick()
    return expect({
      open,
      confirmed: world.view().festival.confirmed,
      sameAt: world.view().festival.at === at,
      year: calendarAt(at).year,
    }).toEqual({ open: true, confirmed: true, sameAt: true, year: 2 })
  })

  it('截止没确认 = 不办：AGE II 全镇心情 −10、记 missed；AGE I 不开窗不罚不记', () => {
    const run = (age: 1 | 2) => {
      const world = townAt(age)
      const open = world.view().festival.open
      advanceTo(world, deadline() - 60)
      const moods = world.view().villagers
      advanceTo(world, deadline() + 60)
      return {
        open,
        mood: moodShifts(moods, world.view().villagers),
        result: world.view().festival.result,
        festivals: world.save().chronicle!.festivals,
      }
    }
    const adult = run(2)
    const young = run(1)
    return expect({
      adult: {
        open: adult.open,
        mood: adult.mood.every((delta) => Math.abs(delta - FESTIVAL_MOOD_MISSED) <= 3),
        result: adult.result,
        festivals: adult.festivals,
      },
      young: {
        open: young.open,
        mood: young.mood.every((delta) => Math.abs(delta) <= 3),
        result: young.result,
        festivals: young.festivals,
      },
    }).toEqual({
      adult: { open: true, mood: true, result: 'missed', festivals: 0 },
      young: { open: false, mood: true, result: null, festivals: 0 },
    })
  })

  it('开席：心情 +40（封顶 100）、经验 +4、镇志记一场、里程碑达成；已确认的截止那刻不罚', () => {
    const world = townAt(2)
    world.input.confirmFestival = true
    world.tick()
    // 截止那刻平静过去（确认过）
    advanceTo(world, deadline() - 60)
    const deadlineMoods = world.view().villagers
    advanceTo(world, deadline() + 60)
    const deadlineQuiet = moodShifts(deadlineMoods, world.view().villagers)
    // 开席
    const at = world.view().festival.at
    advanceTo(world, at - 60)
    const moods = world.view().villagers
    const exp = world.view().experience.value
    advanceTo(world, at + 60)
    return expect({
      deadlineQuiet: deadlineQuiet.every((delta) => Math.abs(delta) <= 3),
      // 基准 60 的人 +40 就顶格：按「+40 封顶 100」算目标值
      mood: moods.every((before) => {
        const now = world.view().villagers.find((each) => each.id === before.id)!
        return Math.abs(now.mood - Math.min(before.mood + FESTIVAL_MOOD, 100)) <= 3
      }),
      exp: world.view().experience.value - exp,
      festivals: world.save().chronicle!.festivals,
      result: world.view().festival.result,
      milestone:
        world.view().chronicle.entries.find((entry) => entry.id === 'grand-festival')!.at !== null,
    }).toEqual({
      deadlineQuiet: true,
      mood: true,
      exp: FESTIVAL_XP + MILESTONE_SPECS.find((spec) => spec.id === 'grand-festival')!.xp,
      festivals: 1,
      result: 'grand',
      milestone: true,
    })
  })
})
