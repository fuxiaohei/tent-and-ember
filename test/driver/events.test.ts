import { describe, expect, it } from 'vitest'

import { sameCoord } from '@src/game/core/hex/coords'

import { GRID_FRAME } from '@src/game/core/hex/grid'

import { type GameEvent } from '@src/game/driver'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp, placeResidence } from '../world/harness'

import {
  EXPERIENCE_AGE2_MAX,
  EXPERIENCE_UNLOCK_CAP,
  EXPERIENCE_UNLOCK_GAIN,
} from '@src/game/core/balance'

import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { makeDriver } from './fixtures'

describe('事件流', () => {
  it('游戏日翻页发一条 day-started：同一天与暂停不发，一次 tick 跨多天也只发一条', () => {
    const { driver, events } = makeDriver()
    const days = (): number => events.filter((event) => event.type === 'day-started').length

    // 两步共 20 游戏小时：还在第一天
    driver.step(60)
    driver.step(60)
    expect(days()).toBe(0)

    // 跨过一次 0 点
    driver.step(24)
    expect(days()).toBe(1)

    // 一次 tick 跨多天也只发一条
    driver.step(360)
    expect(days()).toBe(2)

    // 暂停不推进、不发
    driver.setSpeed(0)
    driver.step(400)
    expect(days()).toBe(2)
  })
  it('经验变动按 notice 发 experience-changed：买科技带 tech、里程碑带 goal，同一条不重发', () => {
    const world = createGameWorld({
      frame: GRID_FRAME,
      resources: { ...EMPTY_RESOURCES, coin: 500, food: 500 },
    })
    placeCamp(world)
    const saved = world.save()
    const { driver, events } = makeDriver()
    driver.loadGame({
      ...saved,
      experience: { ...saved.experience!, age: 2, value: EXPERIENCE_AGE2_MAX },
    })
    const xpEvents = (): GameEvent[] =>
      events.filter((event) => event.type === 'experience-changed')

    driver.buyTech('tax')
    driver.step(0)
    expect(xpEvents()).toEqual([
      { type: 'experience-changed', reason: 'tech', delta: EXPERIENCE_UNLOCK_GAIN },
    ])
    expect(driver.view().experience).toMatchObject({
      value: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_GAIN,
      cap: EXPERIENCE_AGE2_MAX + EXPERIENCE_UNLOCK_CAP,
    })
    driver.step(0)
    expect(xpEvents()).toHaveLength(1)

    {
      // 木头留 120、金币留 90：付完费用后够买 Taxation，但不到 wood-stock / coin-purse 的门槛
      const world = createGameWorld({
        frame: GRID_FRAME,
        resources: { ...EMPTY_RESOURCES, wood: 120, stone: 500, food: 500, coin: 90 },
      })
      placeCamp(world)
      const spot = freeSpot(world.view(), 'lumber-camp')!
      world.input.place = { building: 'lumber-camp', coord: spot }
      world.tick()
      for (let hour = 0; hour < 24; hour++) {
        const site = world.view().sites.find((entry) => sameCoord(entry.coord, spot))
        if (site?.stage === 'finished') break
        advanceTo(world, world.view().seconds + 3600)
      }
      const saved = world.save()
      const { driver, events } = makeDriver()
      // 读档时镇志是空的：已建成的伐木场第一帧照常达成
      driver.loadGame({
        ...saved,
        chronicle: {
          milestones: [],
          deliveries: 0,
          trades: 0,
          tradeValue: 0,
          incidentAt: null,
          festivals: 0,
          petitions: 0,
          orders: 0,
          foundedAt: null,
          events: [],
          departures: 0,
        },
      })
      driver.step(0)
      driver.buyTech('tax')
      driver.step(0)
      driver.step(0)
      const xpEvents = events.filter((event) => event.type === 'experience-changed')
      expect({
        milestone: xpEvents[0],
        milestoneHasGoal: xpEvents[0] !== undefined && 'goal' in xpEvents[0],
        tech: xpEvents[1],
        techHasGoal: xpEvents[1] !== undefined && 'goal' in xpEvents[1],
        total: xpEvents.length,
      }).toEqual({
        milestone: {
          type: 'experience-changed',
          reason: 'milestone',
          delta: 4,
          goal: 'lumber-camp',
        },
        milestoneHasGoal: true,
        tech: { type: 'experience-changed', reason: 'tech', delta: EXPERIENCE_UNLOCK_GAIN },
        techHasGoal: false,
        total: 2,
      })
    }
  })
  it('大事记：读档不补报旧条目，新条目逐条发 chronicle-entry', () => {
    // 断粮世界：一个居所村民挂上离乡计时，档里再塞两条旧大事记当存量
    const world = createGameWorld({
      frame: GRID_FRAME,
      resources: { ...EMPTY_RESOURCES, wood: 500, stone: 500 },
    })
    placeCamp(world)
    const residence = placeResidence(world)
    const leaver = world.view().villagers.find((villager) => sameCoord(villager.home, residence))!
    const saved = world.save()
    const { driver, events } = makeDriver()
    driver.loadGame({
      ...saved,
      villagers: saved.villagers.map((villager) =>
        villager.id === leaver.id
          ? { ...villager, mood: 0, leavingSince: saved.seconds }
          : villager,
      ),
      chronicle: {
        ...saved.chronicle!,
        events: [
          { type: 'departure', at: 0, name: 'Old One' },
          { type: 'arrival', at: 1, name: 'Old Two' },
        ],
      },
    })
    // 一拍跨过离乡拍点：旧条目不补报，只有新走的那条发出来
    driver.step(330)
    const entries = events.filter((event) => event.type === 'chronicle-entry')
    expect(entries.map((event) => event.entry.name)).toEqual([leaver.name])
  })
})
