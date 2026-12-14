import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RESOURCES,
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  GAME_SECONDS_PER_REAL_SECOND,
  START_GAME_SECONDS,
} from '@src/game/core/balance'
import { buildBlock, isCampBuilding, totalGameSecondsOf } from '@src/game/core/construction'

import { omenOf, omenSeasonOf } from '@src/game/core/omen'

import { hexDistance } from '@src/game/core/hex/coords'

import { DEFAULT_SPEED } from '@src/game/core/gameTime'
import { GRID_FRAME } from '@src/game/core/hex/grid'

import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { type GameSave } from '@src/game/core/save'
import { DEFAULT_MEAL_KINDS, type MealKind } from '@src/game/core/consumption'

import { createGameWorld } from '@src/game/world/gameWorld'

import { advanceTo, freeSpot, placeCamp } from './harness'
import { age2Town, campSave } from './fixtures'

describe('口粮与消耗', () => {
  it('人口按 12 小时吃一餐：食物 / 鱼从仓储扣；冬天另扣柴火，仓储空时只记缺口不出负数', () => {
    const world = createGameWorld({
      seed: 77,
      startSeconds: START_GAME_SECONDS,
    })
    placeCamp(world)

    const jumpTo = (target: number): void => advanceTo(world, target)

    // 每小时按 4 人 × 1/12 份扣，12:00 已结算 09 / 10 / 11 / 12 四次
    jumpTo(9 * 3600)
    expect(world.view().meal.at).toBe(9 * 3600)
    expect(world.view().meal.food).toBeCloseTo(4 / 12)
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 4 / 12)

    jumpTo(12 * 3600)
    const fed = world.view()
    expect(fed.meal.at).toBe(12 * 3600)
    expect(fed.meal.food).toBeCloseTo(4 / 12)
    expect(fed.storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 4 / 3)
    // 春天不烧柴：木头只走维护费，营地 1 座 × 1/24 每小时
    expect(fed.storage.wood).toBeCloseTo(DEFAULT_RESOURCES.wood - 4 / 24)

    // 同一时刻再 tick 不重复扣
    world.tick()
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 4 / 3)

    // 到 14:00 共结算 6 次，4 人一共吃掉 2 点，速度仍是每人 12 小时 1 点
    jumpTo(14 * 3600)
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 2)

    // 一次跨过 18 个餐点推到次日 08:00：每餐各结算一次，不补扣
    jumpTo(START_GAME_SECONDS + DAY_GAME_SECONDS)
    expect(world.view().meal).toMatchObject({
      at: DAY_GAME_SECONDS + START_GAME_SECONDS,
      unfed: 0,
      cold: 0,
    })
    expect(world.view().meal.food).toBeCloseTo(4 / 12)
    expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 8)

    {
      const winter = 3 * DAYS_PER_SEASON * DAY_GAME_SECONDS
      // 柴火受冬景（暖冬 / 严冬）影响：挑一个第 1 年年景不落冬天的种子，这条测的是基础消耗
      let seed = 1
      while (omenSeasonOf(omenOf(seed, 1)) === 'winter') seed += 1
      const world = createGameWorld({
        seed,
        startSeconds: winter + START_GAME_SECONDS,
      })
      placeCamp(world)

      world.input.realSeconds =
        (winter + 12 * 3600 - world.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      world.tick()
      expect(world.view().meal).toMatchObject({ at: winter + 12 * 3600, cold: 0 })
      expect(world.view().meal.wood).toBeCloseTo(4 / 8)
      // 柴火 4 人 × 4 小时 × 1/8 + 维护费 4×1/24
      expect(world.view().storage.wood).toBeCloseTo(DEFAULT_RESOURCES.wood - 2 - 4 / 24)
      // 冬天每 8 小时 1 点：4 人 × 1/8 = 每小时 0.5 点，09~12 共 2 点
      expect(world.view().meal.food).toBeCloseTo(1 / 2)
      expect(world.view().storage.food).toBeCloseTo(DEFAULT_RESOURCES.food - 2)

      // 仓储空时记缺口：扣到 0 为止，不出现负数
      const empty = createGameWorld({
        seed: 77,
        startSeconds: START_GAME_SECONDS,
        resources: EMPTY_RESOURCES,
      })
      const emptyCamp = empty
        .view()
        .grid.cells.find((cell) => buildBlock('base-camp', cell, empty.view().tiles, []) === null)!
      empty.input.place = { building: 'base-camp', coord: emptyCamp }
      empty.tick()
      empty.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
      empty.tick()
      empty.input.realSeconds =
        (12 * 3600 - empty.view().seconds) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
      empty.tick()
      expect(empty.view().meal).toMatchObject({ food: 0, fish: 0 })
      expect(empty.view().meal.unfed).toBeCloseTo(4 / 12)
      expect(empty.view().storage).toMatchObject({ wood: 0, stone: 0, food: 0, fish: 0 })
    }
  })
  it('AGE1 建筑日常维护只收木头：每座每天 1 点、只算建成的；扣到 0 为止', () => {
    // seed 1：这张图放得下五座仓库（77 那张的营地口袋太小）
    const world = createGameWorld({
      seed: 1,
      resources: { ...EMPTY_RESOURCES, wood: 600, stone: 200, food: 1000, fish: 0 },
    })
    placeCamp(world)

    // 五座仓库：4 个工人各盖一座，第五座没工人，永远停在地基
    for (let at = 0; at < 5; at++) {
      const spot = freeSpot(world.view(), 'warehouse')!

      world.input.place = { building: 'warehouse', coord: spot }
      world.tick()
    }
    const jumpTo = (target: number): void => advanceTo(world, target)
    const builds = world
      .view()
      .sites.filter((site) => site.building === 'warehouse' && site.startedAt !== null)
    jumpTo(Math.max(...builds.map((site) => site.startedAt! + totalGameSecondsOf('warehouse'))))
    // 建成的是营地 + 4 座仓库 = 5 座，维护费按 5 座收，第五座工地不算
    expect(world.view().sites.filter((site) => site.stage !== 'finished')).toHaveLength(1)

    const before = world.view().storage
    jumpTo(world.view().seconds + DAY_GAME_SECONDS)
    const after = world.view().storage
    expect(before.wood - after.wood).toBeCloseTo(5)
    // AGE1 不收石头
    expect(before.stone - after.stone).toBeCloseTo(0)

    // 扣到 0 为止：木头只有 1 点，付完归 0 后不再往下扣；石头整场不动
    const bare = createGameWorld({
      seed: 77,
      startSeconds: START_GAME_SECONDS,
      resources: { ...EMPTY_RESOURCES, wood: 1, stone: 1, food: 500, fish: 0 },
    })
    const bareCamp = bare
      .view()
      .grid.cells.find((cell) => buildBlock('base-camp', cell, bare.view().tiles, []) === null)!
    bare.input.place = { building: 'base-camp', coord: bareCamp }
    bare.tick()
    bare.input.realSeconds = totalGameSecondsOf('base-camp') / GAME_SECONDS_PER_REAL_SECOND
    bare.tick()
    const bareBefore = bare.view().storage
    bare.input.realSeconds = (2 * DAY_GAME_SECONDS) / (GAME_SECONDS_PER_REAL_SECOND * DEFAULT_SPEED)
    bare.tick()
    const bareAfter = bare.view().storage
    expect(bareBefore.wood - bareAfter.wood).toBeCloseTo(1)
    expect(bareAfter.wood).toBeCloseTo(0)
    expect(bareAfter.stone).toBeCloseTo(1)
  })

  it('AGE2 起维护加石头：木每座 1 点、石每两座向上取整 1 点；扣到 0 为止', () => {
    // 大营 + 两座仓库 = 3 座：每天木 3、石 ⌈3/2⌉ = 2
    const world = age2Town()
    for (let at = 0; at < 2; at++) {
      const spot = freeSpot(world.view(), 'warehouse')!
      world.input.place = { building: 'warehouse', coord: spot }
      world.tick()
    }
    const builds = world.view().sites.filter((site) => site.building === 'warehouse')
    advanceTo(
      world,
      Math.max(...builds.map((site) => site.startedAt! + totalGameSecondsOf('warehouse'))),
    )
    expect(world.view().sites.filter((site) => site.stage !== 'finished')).toHaveLength(0)

    const before = world.view().storage
    advanceTo(world, world.view().seconds + DAY_GAME_SECONDS)
    const after = world.view().storage
    expect(before.wood - after.wood).toBeCloseTo(3)
    expect(before.stone - after.stone).toBeCloseTo(2)

    // 扣到 0 为止：石头只有 1 点，付完归 0 后不再往下扣，木头照付
    const bare = age2Town(500, 1)
    const bareBefore = bare.view().storage
    advanceTo(bare, bare.view().seconds + 2 * DAY_GAME_SECONDS)
    const bareAfter = bare.view().storage
    expect(bareBefore.stone - bareAfter.stone).toBeCloseTo(1)
    expect(bareAfter.stone).toBeCloseTo(0)
    expect(bareBefore.wood - bareAfter.wood).toBeCloseTo(2)
  })
  describe('口粮选择', () => {
    it('旧档没有 mealChoices、空数组或未知项都读默认，存回去带上字段', () => {
      const { save } = campSave()
      const world = createGameWorld({
        save: { ...save, mealChoices: undefined },
      })
      expect(world.view().mealChoices).toEqual(DEFAULT_MEAL_KINDS)
      expect(world.save().mealChoices).toEqual(DEFAULT_MEAL_KINDS)

      {
        const { save } = campSave()
        const empty = createGameWorld({ save: { ...save, mealChoices: [] } })
        expect(empty.view().mealChoices).toEqual(DEFAULT_MEAL_KINDS)
        const junk = createGameWorld({
          save: { ...save, mealChoices: ['coin'] as unknown as MealKind[] },
        })
        expect(junk.view().mealChoices).toEqual(DEFAULT_MEAL_KINDS)
      }
    })

    it('改选择当拍生效；只吃勾选的种类，只勾熏鱼按份扣、食物与鱼不动', () => {
      const { save } = campSave()
      const world = createGameWorld({ save })
      world.input.mealChoices = ['smoked-fish']
      world.tick()
      expect(world.view().mealChoices).toEqual(['smoked-fish'])
      expect(world.save().mealChoices).toEqual(['smoked-fish'])

      {
        const at = 7200
        const { save } = campSave()
        const fed = (
          choices: readonly MealKind[],
          stock: { food: number; fish: number },
        ): GameSave => ({
          ...save,
          seconds: at - 600,
          mealChoices: choices,
          consumption: { ...save.consumption, lastMealAt: 3600 },
          storage: {
            ...save.storage,
            camp: { ...save.storage.camp, food: stock.food, fish: stock.fish },
          },
        })
        const run = (choices: readonly MealKind[], stock: { food: number; fish: number }) => {
          const world = createGameWorld({ save: fed(choices, stock) })
          world.input.realSeconds = 1
          world.tick()
          return world.view()
        }
        // 只勾鱼、鱼是空的：食物 100 一点不动，这一餐记 4/12 份缺口
        const fishOnly = run(['fish'], { food: 100, fish: 0 })
        expect(fishOnly.storage.food).toBe(100)
        expect(fishOnly.meal).toMatchObject({ food: 0, fish: 0 })
        expect(fishOnly.meal.unfed).toBeCloseTo(4 / 12)
        // 只勾食物、食物是空的：鱼 50 一点不动
        const foodOnly = run(['food'], { food: 0, fish: 50 })
        expect(foodOnly.storage.fish).toBe(50)
        expect(foodOnly.meal).toMatchObject({ food: 0, fish: 0 })
        expect(foodOnly.meal.unfed).toBeCloseTo(4 / 12)
        // 默认两种都吃：4 人共扣 4/12 份，没缺口
        const both = run(DEFAULT_MEAL_KINDS, { food: 100, fish: 50 })
        expect(both.meal).toMatchObject({ unfed: 0 })
        expect(both.storage.food + both.storage.fish).toBeCloseTo(150 - 4 / 12)
      }

      {
        const at = 7200
        const { save } = campSave()
        const smoked = createGameWorld({
          save: {
            ...save,
            seconds: at - 600,
            mealChoices: ['smoked-fish'],
            consumption: { ...save.consumption, lastMealAt: 3600 },
            storage: {
              ...save.storage,
              camp: { ...save.storage.camp, food: 100, fish: 50, 'smoked-fish': 10 },
            },
          },
        })
        smoked.input.realSeconds = 1
        smoked.tick()
        const view = smoked.view()
        // 4 人 × 1/12 份 = 1/3 份；1 条熏鱼顶 3 份 → 吃掉 1/9 条
        expect(view.meal.smokedFish).toBeCloseTo(1 / 9)
        expect(view.meal.unfed).toBeCloseTo(0)
        expect(view.storage['smoked-fish']).toBeCloseTo(10 - 1 / 9)
        expect(view.storage.food).toBe(100)
        expect(view.storage.fish).toBe(50)
      }
    })
  })
  describe('消耗预估', () => {
    it('消耗预估：营地 + 4 人的每天 / 过冬数字，冬天第三天按剩余天数，建筑加木；AGE1 不估石头', () => {
      const { save } = campSave()
      const spring = createGameWorld({ save })
      expect(spring.view().town).toEqual({
        daily: { meals: 8, wood: 1, stone: 0 },
        winterDays: 5,
        winter: { meals: 60, wood: 65, stone: 0 },
      })

      // 加一座建成的仓库：木 +1/天，石两座仍是 1
      const probe = createGameWorld({ save })
      const view = probe.view()
      const camp = view.sites.find((site) => isCampBuilding(site.building))!.coord
      const spot = view.grid.cells
        .filter((cell) => buildBlock('warehouse', cell, view.tiles, view.sites) === null)
        .sort((a, b) => hexDistance(a, camp) - hexDistance(b, camp))[0]!
      const two = createGameWorld({
        save: {
          ...save,
          sites: [
            ...save.sites,
            { building: 'warehouse', coord: spot, startedAt: 0, workers: [], paused: false },
          ],
        },
      })
      expect(two.view().town.daily).toEqual({ meals: 8, wood: 2, stone: 0 })

      const { save: winterSave } = campSave()
      const winter = createGameWorld({
        save: { ...winterSave, seconds: 17 * DAY_GAME_SECONDS + 8 * 3600 },
      })
      expect(winter.view().town).toEqual({
        daily: { meals: 12, wood: 13, stone: 0 },
        winterDays: 3,
        winter: { meals: 36, wood: 39, stone: 0 },
      })

      // AGE2 起预估里才有石头：大营 1 座，每天木 1 石 1
      const grown = age2Town()
      expect(grown.view().town.daily).toEqual({ meals: 16, wood: 1, stone: 1 })
    })
  })
})
