/**
 * 离乡的世界集成测试：计时、拍点、每天一个、营地豁免与镇志。
 *
 * 计时只在心情挂进想走档时活着（回升就清），所以用例都断着粮跑；
 * 断粮会把全镇的计时一起摇起来，不提的人统一挂远期、不碍断言。
 */
import { describe, expect, it } from 'vitest'
import { GUEST_WAIT_GAME_SECONDS, MOOD_BASE } from '@src/game/core/balance'
import { type PlaceableBuilding } from '@src/game/core/construction'
import { gameSecondsOf } from '@src/game/core/gameTime'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { GameSave } from '@src/game/core/save'
import type { ChronicleState } from '@src/game/world/schema'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp, placeResidence } from './harness'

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
  const residence = placeResidence(world)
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
  it('挂满 48 游戏小时的人在之后第一个 08:00 走；差一小时顺延到明天', () => {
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

    {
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
    }
  })

  it('一天只走一个且营地人豁免：挂最久的先走，其余顺延，营地人不挡队列', () => {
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
    const stillOne = world
      .view()
      .villagers.filter((villager) => villager.id === first.id || villager.id === second.id).length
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

    {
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
    }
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

/** 落一座建筑并推到建成 */
function placeLike(world: GameWorld, building: PlaceableBuilding): TileCoord {
  const at = freeSpot(world.view(), building)!
  world.input.place = { building, coord: at }
  world.tick()
  const siteOf = () => world.view().sites.find((site) => sameCoord(site.coord, at))
  for (let hour = 0; hour < 12 && siteOf()?.stage !== 'finished'; hour++) {
    advanceTo(world, world.view().seconds + 3600)
  }
  return at
}

/** 营地 + 市场 + 居住营地建完的存档：`removed` 个住户被挪走当离乡、留出空位 */
function guestTown(
  startSeconds: number,
  removed: number,
  withMarket = true,
): { save: GameSave; vacancyHome: TileCoord } {
  const world = createGameWorld({
    frame: GRID_FRAME,
    seed: 20261113,
    startSeconds,
    resources: { ...EMPTY_RESOURCES, wood: 800, stone: 800, food: 800 },
  })
  placeCamp(world)
  if (withMarket) placeLike(world, 'market')
  const residence = placeResidence(world)
  const save = world.save()
  let gone = 0
  return {
    vacancyHome: residence,
    save: {
      ...save,
      villagers: save.villagers.filter((villager) => {
        if (gone >= removed || !sameCoord(villager.home, residence)) return true
        gone += 1
        return false
      }),
    },
  }
}

describe('迁入', () => {
  it('春 D2 08:00 从入口点出发、走到中心等人答复；没旗标这波不来', () => {
    const { save } = guestTown(START, 2)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    advanceTo(world, gameSecondsOf(1, 'spring', 2, 8) - 60)
    const before = world.view().guests
    advanceTo(world, gameSecondsOf(1, 'spring', 2, 8) + 60)
    const walking = world.view().guests
    const arriveAt = world.save().arrivals!.arriveAt
    advanceTo(world, arriveAt + 60)
    const waiting = world.view().guests
    // 没立市场的镇子没有入口点：同一时刻不出人
    const noPost = createGameWorld({ frame: GRID_FRAME, save: guestTown(START, 2, false).save })
    advanceTo(noPost, gameSecondsOf(1, 'spring', 2, 8) + 60)
    expect({
      before,
      walking: walking?.phase ?? null,
      waiting: waiting?.phase ?? null,
      noPost: noPost.view().guests,
    }).toEqual({ before: null, walking: 'walking', waiting: 'waiting', noPost: null })
  })

  it('人数按缺人摇、恒不超空位：空 1 位来 1 个、空 2 位来 1~2 个、没空位不来', () => {
    /** 这一波来了几个人 */
    const waveCount = (removed: number): number => {
      const world = createGameWorld({ frame: GRID_FRAME, save: guestTown(START, removed).save })
      advanceTo(world, gameSecondsOf(1, 'spring', 2, 8) + 60)
      return world.view().guests?.people.length ?? 0
    }
    expect({
      one: waveCount(1),
      twoInBand: (() => {
        const count = waveCount(2)
        return count >= 1 && count <= 2
      })(),
      none: waveCount(0),
    }).toEqual({ one: 1, twoInBand: true, none: 0 })
  })

  it('门外客人：收下填入住处并记 arrival；请回 / 超时不记，等待中读档接着等', () => {
    const { save, vacancyHome } = guestTown(START, 2)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    advanceTo(world, gameSecondsOf(1, 'spring', 2, 8) + 60)
    const arriveAt = world.save().arrivals!.arriveAt
    advanceTo(world, arriveAt + 60)
    const waiting = world.view().guests!
    const beforeIds = world.view().villagers.map((villager) => villager.id)
    world.input.guests = 'accept'
    world.tick()
    const after = world.view()
    const joined = after.villagers.filter((villager) => !beforeIds.includes(villager.id))
    expect({
      joined: joined.length,
      home: joined.every((villager) => sameCoord(villager.home, vacancyHome)),
      mood: joined.every((villager) => villager.mood === MOOD_BASE),
      unique:
        new Set(after.villagers.map((villager) => villager.id)).size === after.villagers.length,
      fresh: joined.every((villager) => villager.id > Math.max(...beforeIds)),
      names: after.chronicle.events.map((entry) => entry.name),
      types: after.chronicle.events.every((entry) => entry.type === 'arrival'),
      guests: after.guests,
      invariant:
        after.homes.reduce((sum, home) => sum + home.residents, 0) === after.villagers.length,
    }).toEqual({
      joined: waiting.people.length,
      home: true,
      mood: true,
      unique: true,
      fresh: true,
      names: waiting.people.map((person) => person.name),
      types: true,
      guests: null,
      invariant: true,
    })

    {
      const { save } = guestTown(START, 2)
      const world = createGameWorld({ frame: GRID_FRAME, save })
      advanceTo(world, gameSecondsOf(1, 'spring', 2, 8) + 60)
      const arriveAt = world.save().arrivals!.arriveAt
      advanceTo(world, arriveAt + 60)
      const beforePeople = world.view().villagers.length
      world.input.guests = 'reject'
      world.tick()
      const rejected = {
        guests: world.view().guests,
        events: world.view().chronicle.events,
        people: world.view().villagers.length,
      }
      // 超时：到截止没答复自动请回；等待中途存档、读档回来还在门口
      const lazy = createGameWorld({ frame: GRID_FRAME, save: guestTown(START, 2).save })
      advanceTo(lazy, gameSecondsOf(1, 'spring', 2, 8) + 60)
      const lazyArriveAt = lazy.save().arrivals!.arriveAt
      advanceTo(lazy, lazyArriveAt + GUEST_WAIT_GAME_SECONDS - 60)
      const stillThere = lazy.view().guests !== null
      const reloaded = createGameWorld({ frame: GRID_FRAME, save: lazy.save() })
      const reloadedWaiting = reloaded.view().guests !== null
      advanceTo(lazy, lazyArriveAt + GUEST_WAIT_GAME_SECONDS + 60)
      expect({
        rejected,
        stillThere,
        reloadedWaiting,
        expired: { guests: lazy.view().guests, events: lazy.view().chronicle.events },
      }).toEqual({
        rejected: { guests: null, events: [], people: beforePeople },
        stillThere: true,
        reloadedWaiting: true,
        expired: { guests: null, events: [] },
      })
    }
  })

  it('客人态：等人答复期间不计人口、不进镇志、不参与离乡', () => {
    const { save } = guestTown(START, 2)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    const before = {
      people: world.view().villagers.length,
      population: world.view().population.people,
    }
    advanceTo(world, gameSecondsOf(1, 'spring', 2, 8) + 60)
    const arriveAt = world.save().arrivals!.arriveAt
    advanceTo(world, arriveAt + 60)
    expect({
      waiting: world.view().guests?.phase ?? null,
      people: world.view().villagers.length,
      population: world.view().population.people,
      events: world.view().chronicle.events,
      sameAsBefore:
        world.view().villagers.length === before.people &&
        world.view().population.people === before.population,
    }).toEqual({
      waiting: 'waiting',
      people: before.people,
      population: before.population,
      events: [],
      sameAsBefore: true,
    })
  })
})

describe('迁入的答复时机', () => {
  it('路上点的答复当没点；压着截止那拍点的答复算数（不被超时吞）', () => {
    // 走到一半就点收下：当没点，人照常走到中心
    const { save } = guestTown(START, 2)
    const world = createGameWorld({ frame: GRID_FRAME, save })
    advanceTo(world, gameSecondsOf(1, 'spring', 2, 8) + 60)
    const arriveAt = world.save().arrivals!.arriveAt
    world.input.guests = 'accept'
    world.tick()
    const midWay = world.view().guests
    advanceTo(world, arriveAt + 60)
    const arrived = world.view().guests
    // 点答复的那一拍正好跨过截止：答复算数，不被超时吞掉
    const lastCall = createGameWorld({ frame: GRID_FRAME, save: guestTown(START, 2).save })
    advanceTo(lastCall, gameSecondsOf(1, 'spring', 2, 8) + 60)
    const deadline = lastCall.save().arrivals!.arriveAt + GUEST_WAIT_GAME_SECONDS
    lastCall.input.guests = 'accept'
    advanceTo(lastCall, deadline + 30)
    expect({
      midWay: midWay?.phase ?? null,
      arrived: arrived?.phase ?? null,
      accepted: {
        guests: lastCall.view().guests,
        events: lastCall.view().chronicle.events.length,
      },
    }).toEqual({
      midWay: 'walking',
      arrived: 'waiting',
      accepted: { guests: null, events: 2 },
    })
  })
})
