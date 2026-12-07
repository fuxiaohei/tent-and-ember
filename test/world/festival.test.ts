/**
 * 节庆的世界结算：一场只结一次、降级链、扣账口径、心情经验与镇志、读档当晚的视图判定。
 *
 * 推进都夹在整点之间（节前 1 分钟 → 节后 1 分钟），避开按小时结算的心情与消耗；
 * 心情带 ±2 的抖动（回归 + 微抖），用带宽断言。
 */
import { describe, expect, it } from 'vitest'
import {
  FESTIVAL_GRAND_COINS,
  FESTIVAL_MARKET_RATE,
  FESTIVAL_MOOD_CANCELLED,
  FESTIVAL_MOOD_GRAND,
  FESTIVAL_MOOD_SIMPLE,
  FESTIVAL_SIMPLE_FOOD,
  FESTIVAL_XP_GRAND,
  FESTIVAL_XP_SIMPLE,
  MILESTONE_SPECS,
  TRADE_SPECS,
} from '@src/game/core/balance'
import { calendarAt, festivalAt, gameSecondsOf, marketRateAt } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'
import { tradeOfferOf } from '@src/game/core/trade'
import type { Villager } from '@src/game/core/villagers'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, placeCamp } from './harness'

/** 开局到第一个节开席前一分钟（17:59，避开整点结算），档位与开局资源按用例给 */
const beforeFestival = (
  choice: 'simple' | 'grand',
  resources: Partial<ResourceStock>,
): { world: GameWorld; at: number } => {
  const world = createGameWorld({
    frame: GRID_FRAME,
    seed: 77,
    resources: { ...EMPTY_RESOURCES, ...resources },
  })
  placeCamp(world)
  world.input.festivalChoice = choice
  world.tick()
  const at = festivalAt(calendarAt(world.view().seconds).year, calendarAt(world.view().seconds).season)
  advanceTo(world, at - 60)
  return { world, at }
}

/** 同一批人的逐人心情位移（按 id 配对） */
const moodShifts = (before: readonly Villager[], after: readonly Villager[]): number[] =>
  after.map((villager) => villager.mood - before.find((each) => each.id === villager.id)!.mood)

describe('节庆的世界结算', () => {
  it('盛办：口粮 ×2 / 人、柴 ×1 / 人、金币 10 只出营地，镇志记一场盛办，grand-festival 里程碑达成', () => {
    const { world, at } = beforeFestival('grand', { food: 100, wood: 100, coin: 30 })
    const people = world.view().villagers.length
    const before = world.save().storage.camp
    advanceTo(world, at + 60)
    const save = world.save()
    expect({
      food: before.food - save.storage.camp.food,
      wood: before.wood - save.storage.camp.wood,
      coin: before.coin - save.storage.camp.coin,
      festivals: save.chronicle!.festivals,
      grandFestivals: save.chronicle!.grandFestivals,
      milestone: world.view().chronicle.entries.find((entry) => entry.id === 'grand-festival')!.at !== null,
    }).toEqual({
      // 18:00 的整点拍又摊了一小时：每人 1/12 份口粮、每座建筑 1/24 木
      food: expect.closeTo(people * 2 + people / 12, 5),
      wood: expect.closeTo(people + 1 / 24, 5),
      coin: FESTIVAL_GRAND_COINS,
      festivals: 1,
      grandFestivals: 1,
      milestone: true,
    })
  })

  it('降级链：营地差 1 个金币、仓库有钱也降简办（金币只出营地）；口粮都付不起就取消，取消不扣账不计数', () => {
    const downgraded = beforeFestival('grand', {
      food: 100,
      wood: 100,
      coin: FESTIVAL_GRAND_COINS - 1,
    })
    const people = downgraded.world.view().villagers.length
    // 仓库塞 50 金币：盛办的 10 个金币也只看营地
    const withWarehouse = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...downgraded.world.save(),
        storage: {
          ...downgraded.world.save().storage,
          warehouses: [{ coord: { col: 0, row: 0 }, stock: { ...EMPTY_RESOURCES, coin: 50 } }],
        },
      },
    })
    const foodBefore = withWarehouse.save().storage.camp.food
    advanceTo(withWarehouse, downgraded.at + 60)
    const cancelled = beforeFestival('grand', {})
    advanceTo(cancelled.world, cancelled.at + 60)
    const after = cancelled.world.save()
    expect({
      // 简办只扣口粮 ×1 / 人，仓库的金币没动
      food: foodBefore - withWarehouse.save().storage.camp.food,
      warehouseCoin: withWarehouse.save().storage.warehouses[0]!.stock.coin,
      result: withWarehouse.view().festival.result,
      cancelledResult: cancelled.world.view().festival.result,
      cancelledCamp: after.storage.camp,
      cancelledFestivals: after.chronicle!.festivals,
    }).toEqual({
      food: expect.closeTo(people * FESTIVAL_SIMPLE_FOOD + people / 12, 5),
      warehouseCoin: 50,
      result: 'simple',
      cancelledResult: 'cancelled',
      cancelledCamp: EMPTY_RESOURCES,
      cancelledFestivals: 0,
    })
  })

  it('三种结果的心情与经验：盛办 +20 / +4、简办 +8 / +2、取消 −6 / 0（心情带 ±2 的回归与抖动）', () => {
    /** 同一时刻开席、只差资源与档位，收回逐人心情位移与经验增量 */
    const run = (choice: 'simple' | 'grand', resources: Partial<ResourceStock>) => {
      const { world, at } = beforeFestival(choice, resources)
      const moods = world.view().villagers
      const exp = world.view().experience.value
      advanceTo(world, at + 60)
      return {
        shifts: moodShifts(moods, world.view().villagers),
        exp: world.view().experience.value - exp,
      }
    }
    const grand = run('grand', { food: 100, wood: 100, coin: 30 })
    const simple = run('simple', { food: 100, wood: 100, coin: 30 })
    // 取消：17:59 把口粮抽到付不起简办，但够 18:00 整点拍的份额 —— 拍里不缺额就不带饥饿污染
    const short = beforeFestival('grand', { food: 100, wood: 100, coin: 30 })
    const shortPeople = short.world.view().villagers.length
    const shortSave = short.world.save()
    const drained = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...shortSave,
        storage: {
          ...shortSave.storage,
          camp: { ...shortSave.storage.camp, food: shortPeople / 2 },
        },
      },
    })
    const drainedMoods = drained.view().villagers
    const drainedExp = drained.view().experience.value
    advanceTo(drained, short.at + 60)
    const cancelled = {
      shifts: moodShifts(drainedMoods, drained.view().villagers),
      exp: drained.view().experience.value - drainedExp,
    }
    const grandXp =
      FESTIVAL_XP_GRAND + MILESTONE_SPECS.find((spec) => spec.id === 'grand-festival')!.xp
    expect({
      grand: grand.shifts.every((delta) => Math.abs(delta - FESTIVAL_MOOD_GRAND) <= 2),
      grandExp: grand.exp,
      simple: simple.shifts.every((delta) => Math.abs(delta - FESTIVAL_MOOD_SIMPLE) <= 2),
      simpleExp: simple.exp,
      cancelled: cancelled.shifts.every((delta) => Math.abs(delta - FESTIVAL_MOOD_CANCELLED) <= 2),
      cancelledExp: cancelled.exp,
    }).toEqual({
      grand: true,
      grandExp: grandXp,
      simple: true,
      simpleExp: FESTIVAL_XP_SIMPLE,
      cancelled: true,
      cancelledExp: 0,
    })
  })

  it('心情 95 的人盛办 +20 不越界：开席后全场 ≤ 100 且高位（取消会掉出带）', () => {
    const { world, at } = beforeFestival('grand', { food: 100, wood: 100, coin: 30 })
    const replay = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...world.save(),
        villagers: world.save().villagers.map((villager) => ({ ...villager, mood: 95 })),
      },
    })
    advanceTo(replay, at + 60)
    expect(replay.view().villagers.every((villager) => villager.mood >= 98 && villager.mood <= 100)).toBe(
      true,
    )
  })

  it('一场只结一次：结完账、计数与结果就定了，再走半小时不第二次', () => {
    const { world, at } = beforeFestival('grand', { food: 100, wood: 100, coin: 30 })
    advanceTo(world, at + 60)
    const snap = () => ({
      camp: world.save().storage.camp,
      festivals: world.save().chronicle!.festivals,
      grandFestivals: world.save().chronicle!.grandFestivals,
    })
    const first = snap()
    // 还在同一小时里走：不引入整点结算的消耗与心情
    advanceTo(world, at + 2000)
    expect(snap()).toEqual(first)
  })

  it('没人不过节：不扣不计，留痕之后当晚才落营地也不补办', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      resources: { ...EMPTY_RESOURCES, food: 100, wood: 100, coin: 30 },
    })
    const at = festivalAt(
      calendarAt(world.view().seconds).year,
      calendarAt(world.view().seconds).season,
    )
    advanceTo(world, at + 60)
    const skipped = {
      festivals: world.save().chronicle!.festivals,
      result: world.view().festival.result,
    }
    placeCamp(world)
    advanceTo(world, world.view().seconds + 600)
    expect({ ...skipped, after: world.save().chronicle!.festivals }).toEqual({
      festivals: 0,
      result: null,
      after: 0,
    })
  })

  it('读档落在当晚：办成的场 holding true（村民外出围火），取消的 holding false，结果来自 lastResult', () => {
    const grand = beforeFestival('grand', { food: 100, wood: 100, coin: 30 })
    advanceTo(grand.world, grand.at + 120)
    const cancelled = beforeFestival('grand', {})
    advanceTo(cancelled.world, cancelled.at + 120)
    const grandReplay = createGameWorld({ frame: GRID_FRAME, save: grand.world.save() })
    const cancelledReplay = createGameWorld({ frame: GRID_FRAME, save: cancelled.world.save() })
    expect({
      grand: {
        result: grandReplay.view().festival.result,
        holding: grandReplay.view().festival.holding,
        out: grandReplay.view().villagersOut,
      },
      cancelled: {
        result: cancelledReplay.view().festival.result,
        holding: cancelledReplay.view().festival.holding,
      },
    }).toEqual({
      grand: { result: 'grand', holding: true, out: true },
      cancelled: { result: 'cancelled', holding: false },
    })
  })

  it('太晚进场不补办：旧档落在节后那天、或散场后才读进来，都当错过留痕', () => {
    const late = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: gameSecondsOf(1, 'spring', 4, 8),
      resources: { ...EMPTY_RESOURCES, food: 100, wood: 100, coin: 30 },
    })
    placeCamp(late)
    advanceTo(late, late.view().seconds + 600)
    const closing = createGameWorld({
      frame: GRID_FRAME,
      seed: 77,
      startSeconds: gameSecondsOf(1, 'spring', 3, 23),
      resources: { ...EMPTY_RESOURCES, food: 100, wood: 100, coin: 30 },
    })
    placeCamp(closing)
    advanceTo(closing, closing.view().seconds + 600)
    expect({
      afterDay: {
        festivals: late.save().chronicle!.festivals,
        result: late.view().festival.result,
      },
      afterClose: {
        festivals: closing.save().chronicle!.festivals,
        result: closing.view().festival.result,
      },
    }).toEqual({
      afterDay: { festivals: 0, result: null },
      afterClose: { festivals: 0, result: null },
    })
  })

  it('赶集：春 / 夏 / 秋 D3 全天卖价 ×1.5 向上取整，冬雪祭与平常日原价', () => {
    expect({
      dawn: marketRateAt(gameSecondsOf(1, 'spring', 3, 0)),
      noon: marketRateAt(gameSecondsOf(1, 'summer', 3, 12)),
      night: marketRateAt(gameSecondsOf(1, 'autumn', 3, 23)),
      winter: marketRateAt(gameSecondsOf(1, 'winter', 3, 12)),
      weekday: marketRateAt(gameSecondsOf(1, 'spring', 2, 12)),
    }).toEqual({
      dawn: FESTIVAL_MARKET_RATE,
      noon: FESTIVAL_MARKET_RATE,
      night: FESTIVAL_MARKET_RATE,
      winter: 1,
      weekday: 1,
    })
    const plain = tradeOfferOf(TRADE_SPECS, 4242, 1)
    const fair = tradeOfferOf(TRADE_SPECS, 4242, 1, marketRateAt(gameSecondsOf(1, 'spring', 3, 12)))
    expect(fair.every((row, index) => row.price === Math.ceil(plain[index]!.price * FESTIVAL_MARKET_RATE))).toBe(
      true,
    )
  })
})
