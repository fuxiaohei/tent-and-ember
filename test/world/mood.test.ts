import { describe, expect, it } from 'vitest'
import { MOOD_JITTER, START_GAME_SECONDS } from '@src/game/core/balance'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { moodBaseOf } from '@src/game/core/mood'
import { initialExperience } from '@src/game/core/experience'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { Villager } from '@src/game/core/villagers'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'

describe('心情的世界结算', () => {
  it('断粮往下掉，吃饱往基准线走', () => {
    const hungry = createGameWorld({ seed: 77, resources: EMPTY_RESOURCES })
    placeCamp(hungry)
    advanceTo(hungry, hungry.view().seconds + 4 * 3600)
    const fed = createGameWorld({
      seed: 77,
      resources: { ...EMPTY_RESOURCES, food: 100, fish: 100 },
    })
    placeCamp(fed)
    // 爬基准最慢 +1/小时，给足 12 小时都进带
    advanceTo(fed, fed.view().seconds + 12 * 3600)
    expect({
      starved: hungry.view().villagers.every((villager) => villager.mood < 60),
      // 抖动 ±J 叠上回归的过冲：稳态带是基准 ±(1 + J) 以内
      recovered: fed.view().villagers.every(
        (villager) => Math.abs(villager.mood - moodBaseOf(villager, null)) <= 1 + MOOD_JITTER,
      ),
    }).toEqual({ starved: true, recovered: true })
  })

  it('享受料 AGE IV 起加心情基准：有布 +10、无布 +0；AGE III 有布也不加', () => {
    const moodWith = (age: number, cloth: number): number => {
      const world = createGameWorld({
        seed: 77,
        resources: { ...EMPTY_RESOURCES, food: 100, fish: 100 },
      })
      placeCamp(world)
      const base = world.save()
      const camp = base.sites.find((site) => site.building === 'base-camp')!.coord
      const replay = createGameWorld({
        save: {
          ...base,
          experience: { ...initialExperience(base.seconds), age },
          supplies: {
            carts: [],
            lastDecayDay: 0,
            lastCheckHour: 0,
            homes: [{ coord: camp, plank: 0, brick: 0, tools: 0, cloth }],
          },
        },
      })
      advanceTo(replay, replay.view().seconds + 12 * 3600)
      const moods = replay.view().villagers.map((villager) => villager.mood)
      return moods.reduce((sum, mood) => sum + mood, 0) / moods.length
    }
    const age4Cloth = moodWith(4, 3)
    const age4None = moodWith(4, 0)
    const age3Cloth = moodWith(3, 3)
    const age3None = moodWith(3, 0)
    expect({
      age4Bonus: age4Cloth - age4None >= 8,
      age3NoBonus: Math.abs(age3Cloth - age3None) <= 2,
    }).toEqual({ age4Bonus: true, age3NoBonus: true })
  })

  it('心情低产出变慢：同样的场子，心情 0 的产出是心情 60 的一半', () => {
    /** 同一局、同一座伐木场，唯一差别是存档里的心情；交回建完后一小时的场内存量 */
    const storedAfterHour = (mood: number): number => {
      const world = createGameWorld({
        seed: 77,
        startSeconds: START_GAME_SECONDS,
      })
      placeCamp(world)
      const spot = freeSpot(world.view(), 'lumber-camp')!
      world.input.place = { building: 'lumber-camp', coord: spot }
      world.tick()
      const site = world.view().sites.find((each) => each.building === 'lumber-camp')!
      advanceTo(world, site.startedAt! + totalGameSecondsOf('lumber-camp'))
      const save = {
        ...world.save(),
        villagers: world.save().villagers.map((villager) => ({ ...villager, mood })),
      }
      const replay = createGameWorld({ save })
      advanceTo(replay, replay.view().seconds + 3600)
      return replay.view().sites.find((each) => each.building === 'lumber-camp')!.harvest!.stored
    }
    const calm = storedAfterHour(60)
    const gloomy = storedAfterHour(0)
    // 只比倍率：绝对值随这批工人的特质走，倍率恒 0.5
    expect({ ratio: gloomy / calm }).toEqual({ ratio: expect.closeTo(0.5, 3) })
  })

  it('旧档村民没心情字段：按基准线读', () => {
    const world = createGameWorld({ seed: 77 })
    placeCamp(world)
    const base = world.save()
    const legacy = {
      ...base,
      villagers: base.villagers.map(({ mood: _mood, ...rest }) => rest) as unknown as Villager[],
    }
    const restored = createGameWorld({ save: legacy })
    expect({
      moods: restored.view().villagers.map((villager) => villager.mood),
      count: restored.view().villagers.length,
    }).toEqual({
      moods: base.villagers.map(() => 60),
      count: base.villagers.length,
    })
  })
})
