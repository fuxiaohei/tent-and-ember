/**
 * 离乡的世界集成测试：计时、拍点、每天一个、营地豁免与镇志。
 *
 * 计时只在心情挂进想走档时活着（回升就清），所以用例都断着粮跑；
 * 断粮会把全镇的计时一起摇起来，不提的人统一挂远期、不碍断言。
 */
import { describe, expect, it } from 'vitest'
import { gameSecondsOf } from '@src/game/core/gameTime'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { GameSave } from '@src/game/core/save'
import type { ChronicleState } from '@src/game/world/schema'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'

const START = gameSecondsOf(1, 'spring', 1, 8)
/** 不提的人挂的远期起点：拍点落在所有用例的窗外 */
const LATER = gameSecondsOf(1, 'spring', 2, 9)

/** 营地 + 居住营地都建完的存档：不给食物，心情挂在想走档计时才不被清 */
function townSave(): { save: GameSave; residence: TileCoord } {
  const world = createGameWorld({
    frame: GRID_FRAME,
    seed: 20261113,
    startSeconds: START,
    resources: { ...EMPTY_RESOURCES, wood: 500, stone: 500 },
  })
  placeCamp(world)
  const residence = freeSpot(world.view(), 'residence')!
  world.input.place = { building: 'residence', coord: residence }
  world.tick()
  for (let hour = 0; hour < 12; hour++) {
    const site = world.view().sites.find((each) => sameCoord(each.coord, residence))
    if (site?.stage === 'finished') break
    advanceTo(world, world.view().seconds + 3600)
  }
  return { save: world.save(), residence }
}

/** 全镇压到想走档：提到的人挂指定时刻，其余挂远期 */
function withLeaving(save: GameSave, leaving: Record<number, number>): GameSave {
  return {
    ...save,
    villagers: save.villagers.map((villager) => ({
      ...villager,
      mood: 0,
      leavingSince: leaving[villager.id] ?? LATER,
    })),
  }
}

describe('离乡', () => {
  it('挂满 48 游戏小时的人在之后的第一个 08:00 离乡，入镇志一条', () => {
    const { save, residence } = townSave()
    const leaver = save.villagers.find((villager) => sameCoord(villager.home, residence))!
    const world = createGameWorld({
      frame: GRID_FRAME,
      save: withLeaving(save, { [leaver.id]: gameSecondsOf(1, 'spring', 1, 8) }),
    })
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8) - 60)
    const thereBefore = world.view().villagers.some((villager) => villager.id === leaver.id)
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8))
    expect({
      thereBefore,
      gone: !world.view().villagers.some((villager) => villager.id === leaver.id),
      departures: world.save().chronicle?.departures,
      events: world.view().chronicle.events,
    }).toEqual({
      thereBefore: true,
      gone: true,
      departures: 1,
      events: [{ type: 'departure', at: gameSecondsOf(1, 'spring', 3, 8), name: leaver.name }],
    })
  })

  it('差一小时不走：明天那个 08:00 才走', () => {
    const { save, residence } = townSave()
    const leaver = save.villagers.find((villager) => sameCoord(villager.home, residence))!
    const world = createGameWorld({
      frame: GRID_FRAME,
      save: withLeaving(save, { [leaver.id]: gameSecondsOf(1, 'spring', 1, 9) }),
    })
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8))
    const stillThere = world.view().villagers.some((villager) => villager.id === leaver.id)
    advanceTo(world, gameSecondsOf(1, 'spring', 4, 8))
    expect({
      stillThere,
      gone: !world.view().villagers.some((villager) => villager.id === leaver.id),
    }).toEqual({ stillThere: true, gone: true })
  })

  it('同日到点也一天只走一个：挂得最久的先走，其余顺延到明天 08:00', () => {
    const { save, residence } = townSave()
    const residents = save.villagers.filter((villager) => sameCoord(villager.home, residence))
    const [first, second] = [residents[0]!, residents[1]!]
    const world = createGameWorld({
      frame: GRID_FRAME,
      // 两人的拍点同是 D3 08:00：`first` 挂得更久先走
      save: withLeaving(save, {
        [first.id]: gameSecondsOf(1, 'spring', 1, 7),
        [second.id]: gameSecondsOf(1, 'spring', 1, 8),
      }),
    })
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8))
    const afterFirst = {
      firstGone: !world.view().villagers.some((villager) => villager.id === first.id),
      secondThere: world.view().villagers.some((villager) => villager.id === second.id),
    }
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8) + 600)
    const stillOne = world.view().villagers.filter(
      (villager) => villager.id === first.id || villager.id === second.id,
    ).length
    advanceTo(world, gameSecondsOf(1, 'spring', 4, 8))
    expect({
      afterFirst,
      stillOne,
      order: world.view().chronicle.events.map((entry) => entry.name),
    }).toEqual({
      afterFirst: { firstGone: true, secondThere: true },
      stillOne: 1,
      order: [first.name, second.name],
    })
  })

  it('SettleMood 过线记计时、回升清空、再掉下来从头计', () => {
    const { save } = townSave()
    const hungry = createGameWorld({ frame: GRID_FRAME, save })
    advanceTo(hungry, START + 12 * 3600)
    const starved = hungry.view().villagers.map((villager) => villager.leavingSince ?? null)
    const withFood = {
      ...hungry.save(),
      storage: { ...hungry.save().storage, camp: { ...EMPTY_RESOURCES, food: 2000 } },
    }
    const fed = createGameWorld({ frame: GRID_FRAME, save: withFood })
    advanceTo(fed, fed.view().seconds + 16 * 3600)
    const recovered = fed.view().villagers.map((villager) => villager.leavingSince ?? null)
    const starvedAgain = createGameWorld({
      frame: GRID_FRAME,
      save: { ...fed.save(), storage: { ...fed.save().storage, camp: EMPTY_RESOURCES } },
    })
    advanceTo(starvedAgain, starvedAgain.view().seconds + 12 * 3600)
    const reStarved = starvedAgain.view().villagers.map((villager) => villager.leavingSince ?? null)
    expect({
      allSet: starved.every((at) => at !== null),
      allCleared: recovered.every((at) => at === null),
      reAnchored: reStarved.every((at, index) => at !== null && at > (starved[index] ?? 0)),
    }).toEqual({ allSet: true, allCleared: true, reAnchored: true })
  })

  it('住营地的不走、也不挡队列：挂得最久的是营地人时走的是居所人', () => {
    const { save, residence } = townSave()
    const homebody = save.villagers.find((villager) => !sameCoord(villager.home, residence))!
    const leaver = save.villagers.find((villager) => sameCoord(villager.home, residence))!
    const world = createGameWorld({
      frame: GRID_FRAME,
      save: withLeaving(save, {
        [homebody.id]: gameSecondsOf(1, 'spring', 1, 6),
        [leaver.id]: gameSecondsOf(1, 'spring', 1, 7),
      }),
    })
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8))
    expect({
      leaverGone: !world.view().villagers.some((villager) => villager.id === leaver.id),
      homebodyThere: world.view().villagers.some((villager) => villager.id === homebody.id),
      timerUntouched: world.view().villagers.find((villager) => villager.id === homebody.id)
        ?.leavingSince,
    }).toEqual({
      leaverGone: true,
      homebodyThere: true,
      timerUntouched: gameSecondsOf(1, 'spring', 1, 6),
    })
  })

  it('走了的空岗下一拍被 AssignJobs 从闲人顶上', () => {
    const { save, residence } = townSave()
    const probe = createGameWorld({ frame: GRID_FRAME, save })
    const coord = freeSpot(probe.view(), 'lumber-camp')!
    const leaver = save.villagers.find((villager) => sameCoord(villager.home, residence))!
    const crew = save.villagers.find((villager) => !sameCoord(villager.home, residence))!
    const marked = withLeaving(save, { [leaver.id]: gameSecondsOf(1, 'spring', 1, 8) })
    const world = createGameWorld({
      frame: GRID_FRAME,
      save: {
        ...marked,
        villagers: marked.villagers.map((villager) =>
          villager.id === leaver.id || villager.id === crew.id
            ? { ...villager, workplace: coord }
            : villager,
        ),
        sites: [
          ...save.sites,
          {
            building: 'lumber-camp',
            coord,
            startedAt: 0,
            workers: [
              { id: leaver.id, arriveAt: 0 },
              { id: crew.id, arriveAt: 0 },
            ],
            paused: false,
          },
        ],
      },
    })
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8))
    // 离乡在同一拍的派工之后：空岗下一拍才被补上
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8) + 60)
    const site = world.save().sites.find((each) => sameCoord(each.coord, coord))!
    expect({
      filled: site.workers.length === 2 && site.workers.some((worker) => worker.id === crew.id),
      leaverGone: !site.workers.some((worker) => worker.id === leaver.id),
    }).toEqual({ filled: true, leaverGone: true })
  })

  it('旧档镇志没有 events / departures：按空读，走人后照常记', () => {
    const { save, residence } = townSave()
    const leaver = save.villagers.find((villager) => sameCoord(villager.home, residence))!
    const legacy = {
      ...withLeaving(save, { [leaver.id]: gameSecondsOf(1, 'spring', 1, 8) }),
    }
    const { events: _events, departures: _departures, ...oldChronicle } = legacy.chronicle!
    const world = createGameWorld({
      frame: GRID_FRAME,
      // 旧档真没有这两个字段：类型按新结构走，断言转型模拟旧档
      save: { ...legacy, chronicle: oldChronicle as unknown as ChronicleState },
    })
    const empty = {
      events: world.view().chronicle.events,
      departures: world.save().chronicle?.departures,
    }
    advanceTo(world, gameSecondsOf(1, 'spring', 3, 8))
    expect({
      empty,
      events: world.view().chronicle.events.length,
      departures: world.save().chronicle?.departures,
    }).toEqual({
      empty: { events: [], departures: 0 },
      events: 1,
      departures: 1,
    })
  })
})
