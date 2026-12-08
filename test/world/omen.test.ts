import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { upkeepCostOf } from '@src/game/core/consumption'
import { gameSecondsOf } from '@src/game/core/gameTime'
import type { FishStock } from '@src/game/core/hex/fish'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { omenOf, type Omen } from '@src/game/core/omen'
import type { GameSave } from '@src/game/core/save'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp, placePlantation } from './harness'

/**
 * 同一张图上做对照：找一个第 1 年 / 第 2 年分别摇到「实验 / 对照」年景的种子，
 * 两个世界只是年份不同，地图、摆位、时刻完全一致，差的只有年景。
 */
function seedPair(first: Omen, second: Omen): number {
  for (let seed = 1; seed <= 100000; seed++) {
    if (omenOf(seed, 1) === first && omenOf(seed, 2) === second) return seed
  }
  throw new Error(`${first}/${second}`)
}

/** 冬天的一局：营地建成、资源管够 */
function winterTown(seed: number, year: number): GameWorld {
  const world = createGameWorld({
    frame: GRID_FRAME,
    seed,
    startSeconds: gameSecondsOf(year, 'winter', 2, 8),
    resources: { ...EMPTY_RESOURCES, wood: 5000, stone: 5000, food: 5000, fish: 5000 },
  })
  placeCamp(world)
  return world
}

/** 秋天的一局：营地 + 建成的伐木场 */
function lumberTown(seed: number, year: number): GameWorld {
  const world = createGameWorld({
    frame: GRID_FRAME,
    seed,
    startSeconds: gameSecondsOf(year, 'autumn', 2, 8),
    resources: { ...EMPTY_RESOURCES, wood: 2000, stone: 1000, food: 1000, fish: 1000, coin: 100 },
  })
  placeCamp(world)
  const lumber = freeSpot(world.view(), 'lumber-camp')!
  world.input.place = { building: 'lumber-camp', coord: lumber }
  world.tick()
  const site = world.view().sites.find((entry) => entry.building === 'lumber-camp')!
  advanceTo(world, site.startedAt! + totalGameSecondsOf('lumber-camp'))
  return world
}

/** 鱼见底的一局：存档把每格鱼压到 0（`since` 钉在开局那一刻），不建营地，回补不靠它 */
function drainedSave(seed: number, seconds: number): GameSave {
  const base = createGameWorld({ frame: GRID_FRAME, seed, startSeconds: seconds })
  const save = base.save()
  return {
    ...save,
    fish: save.fish.map((entry): readonly [string, FishStock] => [
      entry[0],
      { ...entry[1], current: 0, since: seconds },
    ]),
  }
}

const fishTotal = (world: GameWorld): number =>
  [...world.view().fish.values()].reduce((sum, stock) => sum + stock.current, 0)

const lumberStored = (world: GameWorld): number =>
  world.view().sites.reduce((sum, site) => sum + (site.harvest?.stored ?? 0), 0)

describe('年景（世界）', () => {
  it('严冬 / 暖冬的实际柴火是常年的 1.3 / 0.7 倍，预估与实扣同一个数', () => {
    const burn = (seed: number, year: number): { estimate: number; burned: number } => {
      const world = winterTown(seed, year)
      const view = world.view()
      const estimate = view.town.daily.wood
      const before = view.storage.wood
      advanceTo(world, view.seconds + DAY_GAME_SECONDS)
      return { estimate, burned: before - world.view().storage.wood }
    }
    const harshSeed = seedPair('harsh-winter', 'cold-spring')
    const warmSeed = seedPair('warm-winter', 'cold-spring')
    const runs = [
      burn(harshSeed, 1),
      burn(harshSeed, 2),
      burn(warmSeed, 1),
      burn(warmSeed, 2),
    ]
    for (const run of runs) expect(run.burned).toBeCloseTo(run.estimate, 4)
    const upkeep = upkeepCostOf(1).wood
    expect(runs[0]!.estimate - upkeep).toBeCloseTo((runs[1]!.estimate - upkeep) * 1.3, 4)
    expect(runs[2]!.estimate - upkeep).toBeCloseTo((runs[3]!.estimate - upkeep) * 0.7, 4)
  })

  it('鱼汛那季鱼回得快、鱼荒那季回得慢；年景不属当季一切照常', () => {
    const seed = seedPair('fish-boom', 'autumn-rain')
    const recovered = (year: number): number => {
      const seconds = gameSecondsOf(year, 'summer', 2, 8)
      const world = createGameWorld({
        frame: GRID_FRAME,
        save: { ...drainedSave(seed, seconds), seconds },
      })
      advanceTo(world, world.view().seconds + 6 * 3600)
      return fishTotal(world)
    }
    const boom = recovered(1)
    const plain = recovered(2)
    // 6 小时：鱼汛 4 步、平常 3 步（第 2 年的年景是秋天的，夏天照常）
    expect(boom).toBeGreaterThan(plain)
    expect(boom / plain).toBeCloseTo(4 / 3, 1)
  })

  it('倒春寒那季作物慢两成；年景不属当季一切照常', () => {
    const seed = seedPair('cold-spring', 'fish-boom')
    const firstDrop = (year: number): number => {
      // 14:00 开局：田在傍晩种下、次日白天熟 —— 成熟落在工作时段里，
      // 首点收成的时刻差才是生长差（熟在夜里会被开工时刻抹平）
      const start = gameSecondsOf(year, 'spring', 2, 14)
      const world = createGameWorld({
        frame: GRID_FRAME,
        seed,
        startSeconds: start,
        resources: { ...EMPTY_RESOURCES, wood: 500, stone: 500, food: 500, fish: 500 },
      })
      placeCamp(world)
      placePlantation(world)
      // 六格田种满（一拍一格）
      for (let i = 0; i < 8; i++) advanceTo(world, world.view().seconds + 3600)
      // 十分钟一拍地等第一点收成：生长只算白天，18 个白工时要跨一两天
      for (let i = 0; i < 360; i++) {
        advanceTo(world, world.view().seconds + 600)
        const farm = world.view().sites.find((site) => site.building === 'plantation')!.farm
        if (farm !== undefined && farm.stored > 0) return world.view().seconds - start
      }
      throw new Error('no harvest')
    }
    const slow = firstDrop(1)
    const plain = firstDrop(2)
    expect(slow).toBeGreaterThan(plain)
    // 18h 熟 +20% = 晚 3.6h 成熟，首点收成跟着晚
    const gap = slow - plain
    expect(gap).toBeGreaterThanOrEqual(3 * 3600)
    expect(gap).toBeLessThanOrEqual(5 * 3600)
  })

  it('秋雨连绵那季木石采集只有八成；年景不属当季一切照常', () => {
    const seed = seedPair('autumn-rain', 'fish-boom')
    const gathered = (year: number): number => {
      const world = lumberTown(seed, year)
      const before = lumberStored(world)
      // 头两个小时的量：攒不满一车，场里的存货就是纯产出
      advanceTo(world, world.view().seconds + 2 * 3600)
      return lumberStored(world) - before
    }
    const rain = gathered(1)
    const plain = gathered(2)
    expect(plain).toBeGreaterThan(0)
    expect(rain / plain).toBeCloseTo(0.8, 1)
  })
})
