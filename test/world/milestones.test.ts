/**
 * 里程碑（世界）：达成送经验与镇志、日历窗口、封顶与旧档、镇志计数。
 */
import { describe, expect, it } from 'vitest'
import {
  CARAVAN_TILE_GAME_SECONDS,
  EXPERIENCE_AGE_START_MAX,
  DAY_GAME_SECONDS,
  MILESTONE_SPECS,
  VILLAGER_MEAL_SETTLE_GAME_SECONDS,
} from '@src/game/core/balance'
import { gameSecondsOf } from '@src/game/core/gameTime'
import type { PlaceableBuilding } from '@src/game/core/construction'
import { EMPTY_MEAL_TALLY } from '@src/game/core/consumption'
import { parseSave, serializeSave, type GameSave } from '@src/game/core/save'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import type { TileCoord } from '@src/game/core/hex/coords'
import { neighbors, sameCoord } from '@src/game/core/hex/coords'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import type { ChronicleState } from '@src/game/world/schema'
import { advanceTo, freeSpot, placeCamp } from './harness'
import { age3Save } from './fixtures'

const DAY = DAY_GAME_SECONDS
/** 年 1 冬 D1 / 年 2 冬 D1 / 年 2 春 D1 的零点（一季 5 天、一年 4 季） */
const WINTER_D1 = 3 * 5 * DAY
const NEXT_SPRING_D1 = 4 * 5 * DAY
const NEXT_WINTER_D1 = NEXT_SPRING_D1 + WINTER_D1

/** 基准局：营地建成的一份存档（口粮充足、没出过事） */
function baseSave(): GameSave {
  const world = createGameWorld({
    resources: { ...EMPTY_RESOURCES, food: 500 },
  })
  placeCamp(world)
  return world.save()
}

/**
 * 从基准局派生一局：定位到某一时刻、给定口粮存量与出事时刻。
 * 消耗结算推到当帧，第一 tick 不再吃粮，判定读数就是给定的存量。
 */
function snapshotWorld(food: number, seconds: number, incidentAt: number | null): GameWorld {
  const save = baseSave()
  const settledAt =
    Math.floor(seconds / VILLAGER_MEAL_SETTLE_GAME_SECONDS) * VILLAGER_MEAL_SETTLE_GAME_SECONDS
  return createGameWorld({
    save: {
      ...save,
      seconds,
      storage: { ...save.storage, camp: { ...EMPTY_RESOURCES, food }, warehouses: [] },
      consumption: { lastMealAt: settledAt, last: { at: settledAt, ...EMPTY_MEAL_TALLY } },
      chronicle: {
        milestones: [],
        deliveries: 0,
        trades: 0,
        tradeValue: 0,
        incidentAt,
        festivals: 0,
        petitions: 0,
        orders: 0,
        foundedAt: null,
        events: [],
        departures: 0,
      },
    },
  })
}

/** 落一座建筑并推到建成（工人要走到位才起算施工），交出格子 */
function placeBuilding(world: GameWorld, building: PlaceableBuilding): TileCoord {
  const at = freeSpot(world.view(), building)!
  world.input.place = { building, coord: at }
  world.tick()
  for (let hour = 0; hour < 24; hour++) {
    const site = world.view().sites.find((entry) => sameCoord(entry.coord, at))
    if (site?.stage === 'finished') break
    advanceTo(world, world.view().seconds + 3600)
  }
  return at
}

/** 存档里的镇志：`save()` 一直带着；没带（旧格式）按空镇志读 */
const chronicleOf = (world: GameWorld): ChronicleState =>
  world.save().chronicle ?? {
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
  }

/** 镇志里已达成的里程碑 id */
const settledIds = (world: GameWorld): readonly string[] =>
  chronicleOf(world).milestones.map((entry) => entry.id)

describe('里程碑（世界）', () => {
  it('放下营地目标条换成 lumber-camp；伐木场建成那一帧送 +4 与一条带 goal 的变动、记进镇志，之后不再给', () => {
    const world = createGameWorld({
      resources: { ...EMPTY_RESOURCES, wood: 100, food: 500 },
    })
    const opening = world.view().goal
    placeCamp(world)
    const ready = world.view()
    placeBuilding(world, 'lumber-camp')
    const built = world.view()
    const notices = built.experience.notices
      .filter((notice) => notice.reason === 'milestone')
      .map(({ reason, delta, goal }) => ({ reason, delta, goal }))
    advanceTo(world, built.seconds + 3600)
    const later = world.view()
    expect({
      opening,
      goalAtCamp: ready.goal,
      goalAfterBuild: built.goal,
      notices,
      settled: settledIds(world),
      laterMilestones: later.experience.notices.filter(
        (notice) => notice.reason === 'milestone',
      ).length,
    }).toEqual({
      opening: { kind: 'camp' },
      goalAtCamp: { kind: 'milestone', id: 'lumber-camp', xp: 4, progress: null },
      goalAfterBuild: { kind: 'milestone', id: 'first-delivery', xp: 2, progress: null },
      notices: [{ reason: 'milestone', delta: 4, goal: 'lumber-camp' }],
      settled: ['lumber-camp'],
      laterMilestones: 1,
    })
  })

  it('winter-stock 只在冬 D1 判：差 1 不算、这一冬不再判，第二年够了才达成', () => {
    const enough = snapshotWorld(240, WINTER_D1 + 8 * 3600, null)
    enough.tick()
    const short = snapshotWorld(239, WINTER_D1 + 8 * 3600, null)
    short.tick()
    advanceTo(short, WINTER_D1 + DAY + 8 * 3600)
    const saved = short.save()
    const nextYear = createGameWorld({
      save: {
        ...saved,
        seconds: NEXT_WINTER_D1 + 8 * 3600,
        storage: { ...saved.storage, camp: { ...EMPTY_RESOURCES, food: 240 }, warehouses: [] },
        consumption: {
          lastMealAt: NEXT_WINTER_D1 + 8 * 3600,
          last: { at: NEXT_WINTER_D1 + 8 * 3600, ...EMPTY_MEAL_TALLY },
        },
      },
    })
    nextYear.tick()
    expect({
      enough: settledIds(enough).includes('winter-stock'),
      shortWinter: settledIds(short).includes('winter-stock'),
      nextYear: settledIds(nextYear).includes('winter-stock'),
    }).toEqual({ enough: true, shortWinter: false, nextYear: true })
  })

  it('winter-clean 在春 D1 判：冬天断过粮不算过，没断过才算', () => {
    const clean = snapshotWorld(60, NEXT_SPRING_D1 + 8 * 3600, null)
    clean.tick()
    const starved = snapshotWorld(60, NEXT_SPRING_D1 + 8 * 3600, WINTER_D1 + 3600)
    starved.tick()
    expect({
      clean: settledIds(clean).includes('winter-clean'),
      starved: settledIds(starved).includes('winter-clean'),
    }).toEqual({ clean: true, starved: false })
  })

  it('经验顶格封顶：delta 0 不进变动队列，镇志照记；没有 chronicle 的旧档按空镇志读，第一帧把已满足的都达成', () => {
    const base = baseSave()
    const capped = createGameWorld({
      save: {
        ...base,
        experience: { ...base.experience!, age: 2, value: EXPERIENCE_AGE_START_MAX },
        chronicle: {
          milestones: [],
          deliveries: 1,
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
      },
    })
    capped.tick()
    const cappedView = capped.view()

    // 旧档（0.2.16 及更早没有 chronicle）：场上有两座建成建筑，读档后第一帧补记
    // 木头留 120：付完两座的费用后不到 wood-stock 的门槛，断言只看建筑那两张
    const played = createGameWorld({
      resources: { ...EMPTY_RESOURCES, wood: 120, stone: 500, food: 500 },
    })
    placeCamp(played)
    placeBuilding(played, 'lumber-camp')
    placeBuilding(played, 'quarry')
    // 过一遍序列化把 chronicle 字段整个丢掉，就是一份旧格式
    const oldSave = parseSave(serializeSave({ ...played.save(), chronicle: undefined }))!
    const restored = createGameWorld({ save: oldSave })
    restored.tick()
    expect({
      cappedNotices: cappedView.experience.notices.filter(
        (notice) => notice.reason === 'milestone',
      ),
      cappedValue: cappedView.experience.value,
      cappedSettled: settledIds(capped),
      oldSettled: settledIds(restored),
      oldAt: chronicleOf(restored).milestones.every((entry) => entry.at > 0),
    }).toEqual({
      cappedNotices: [],
      cappedValue: EXPERIENCE_AGE_START_MAX,
      cappedSettled: ['first-delivery'],
      oldSettled: ['lumber-camp', 'quarry'],
      oldAt: true,
    })
  })

  it('计数：一车送到记一笔 deliveries，一单成交记一笔 trades，断粮的小时记下 incidentAt，没事的小时不改', () => {
    // 送到：一辆已经到站的车在这一帧卸货
    const base = baseSave()
    const campCoord = base.sites.find((site) => site.building === 'base-camp')!.coord
    const arrived = createGameWorld({
      save: {
        ...base,
        carts: [
          {
            camp: { col: campCoord.col + 3, row: campCoord.row },
            dest: campCoord,
            kind: 'wood',
            load: 10,
            departAt: base.seconds - 600,
            arriveAt: base.seconds - 1,
            backAt: base.seconds + 600,
            delivered: false,
          },
        ],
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
      },
    })
    const beforeDeliveries = chronicleOf(arrived).deliveries
    arrived.tick()

    // 成交：商队驻扎时卖一单
    const town = createGameWorld({
      startSeconds: gameSecondsOf(1, 'summer', 3, 15),
      resources: { ...EMPTY_RESOURCES, wood: 1000, stone: 1000, food: 1000, fish: 1000 },
    })
    placeCamp(town)
    town.input.place = { building: 'market', coord: freeSpot(town.view(), 'market')! }
    town.tick()
    advanceTo(town, gameSecondsOf(1, 'summer', 4, 10) + 300)
    const trip = town.save().caravanTrip!
    const walk = (trip.route.length - 1) * CARAVAN_TILE_GAME_SECONDS
    advanceTo(town, Math.max(trip.startAt + walk, gameSecondsOf(1, 'summer', 4, 18)) + 60)
    const beforeTrades = chronicleOf(town).trades
    const row = town.view().trade.offer.find((item) => item.max >= 1)!
    town.input.trade = { lots: { [row.kind]: 1 } }
    town.tick()

    // 出事：没口粮的每一小时都记时刻；有柴有粮的不改
    const starving = createGameWorld({ resources: EMPTY_RESOURCES })
    placeCamp(starving)
    advanceTo(starving, 3600)
    const fed = createGameWorld({
      resources: { ...EMPTY_RESOURCES, wood: 500, food: 500 },
    })
    placeCamp(fed)
    advanceTo(fed, 3600)
    advanceTo(fed, 7200)
    expect({
      beforeDeliveries,
      deliveries: chronicleOf(arrived).deliveries,
      beforeTrades,
      trades: chronicleOf(town).trades,
      incident: chronicleOf(starving).incidentAt,
      clean: chronicleOf(fed).incidentAt,
    }).toEqual({
      beforeDeliveries: 0,
      deliveries: 1,
      beforeTrades: 0,
      trades: 1,
      incident: 3600,
      clean: null,
    })
  })
})


describe('AGE III 里程碑（世界）', () => {
  it('十条 AGE III 里程碑逐条达成一次、送对应经验并记入镇志；后续帧不重复', () => {
    const base = age3Save()
    const camp = base.sites[0]!.coord
    const prior = base.chronicle?.milestones ?? []
    // 五座线路建筑与石院居所都已建成（动工时刻远在过去）
    const built = [
      'stone-residence',
      'migrant-camp',
      'clay-pit',
      'iron-mine',
      'brick-kiln',
      'workshop',
    ] as const
    const world = createGameWorld({
      save: {
        ...base,
        tech: {
          owned: ['land1', 'bricks', 'tool-forge', 'machinery'],
          lastTaxAt: 0,
        },
        sites: [
          ...base.sites,
          ...built.map((building, index) => ({
            building,
            coord: neighbors(camp.col, camp.row)[index]!,
            startedAt: base.seconds - 100000,
            workers: [],
            paused: false,
          })),
        ],
        storage: {
          ...base.storage,
          camp: {
            ...base.storage.camp,
            brick: 40,
            tools: 30,
          },
        },
        chronicle: {
          ...base.chronicle!,
          milestones: prior.filter((entry) => {
            const spec = MILESTONE_SPECS.find((item) => item.id === entry.id)
            return spec !== undefined && spec.age < 3
          }),
        },
      },
    })
    world.tick()
    const after = world.view()
    const ids = settledIds(world)
    const age3Ids = MILESTONE_SPECS.filter((spec) => spec.age === 3).map((spec) => spec.id)
    const age3Xp = 4 + 3 + 3 + 3 + 4 + 4 + 4 + 4 + 4 + 6
    expect({
      done: age3Ids.filter((id) => ids.includes(id)),
      value: after.experience.value,
      later: (() => {
        world.tick()
        return {
          count: chronicleOf(world).milestones.length,
          value: world.view().experience.value,
        }
      })(),
    }).toEqual({
      done: age3Ids,
      value: age3Xp,
      later: { count: MILESTONE_SPECS.length, value: age3Xp },
    })
    // 变动队列只留 8 条：十条一帧结算，留住的是表序尾八条
    expect(
      after.experience.notices
        .filter((notice) => notice.reason === 'milestone')
        .map((notice) => notice.goal),
    ).toEqual(age3Ids.slice(-8))
  })
})
