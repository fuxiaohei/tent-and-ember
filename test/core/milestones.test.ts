/**
 * 里程碑判定：达成条件、日历窗口与目标条的选条。
 */
import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  MILESTONE_SPECS,
  SMOKED_FISH_MEAL_VALUE,
  type MilestoneId,
  type TechId,
} from '@src/game/core/balance'
import {
  totalGameSecondsOf,
  type BuildSite,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import type { MealKind } from '@src/game/core/consumption'
import {
  mealStockOf,
  milestoneFactsOf,
  milestoneMet,
  milestoneProgressOf,
  nextMilestoneOf,
  winterCleanOf,
  type MilestoneFacts,
  type MilestoneRef,
} from '@src/game/core/milestones'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'

const DAY = DAY_GAME_SECONDS
/** 开局是春 D1 08:00 */
const START = 8 * 3600
/** 年 1 冬 D1 / 冬 D2 / 年 2 春 D1 的零点：一季 5 天、一年 4 季 */
const WINTER_D1 = 3 * DAYS_PER_SEASON * DAY
const WINTER_D2 = WINTER_D1 + DAY
const NEXT_SPRING_D1 = 4 * DAYS_PER_SEASON * DAY

const ALL_MEALS: readonly MealKind[] = ['food', 'fish', 'smoked-fish']

const specOf = (id: MilestoneId): MilestoneRef =>
  MILESTONE_SPECS.find((spec) => spec.id === id)!

/** 一座建筑：`startedAt` 是动工时刻，读数那一刻按建造时长判建成 / 在建 */
const siteOf = (building: PlaceableBuilding, startedAt: number | null): BuildSite => ({
  building,
  coord: { col: 0, row: 0 },
  startedAt,
  workers: [],
  paused: false,
})

/** 收一份判定读数：没给的按空世界 */
function facts(overrides: {
  seconds?: number
  sites?: readonly BuildSite[]
  storage?: ResourceStock
  people?: number
  mealChoices?: readonly MealKind[]
  deliveries?: number
  trades?: number
  festivals?: number
  incidentAt?: number | null
  age?: number
  techOwned?: readonly TechId[]
  parcels?: readonly number[]
} = {}): MilestoneFacts {
  return milestoneFactsOf({
    seconds: overrides.seconds ?? START,
    sites: overrides.sites ?? [],
    storage: overrides.storage ?? EMPTY_RESOURCES,
    people: overrides.people ?? 0,
    mealChoices: overrides.mealChoices ?? ALL_MEALS,
    deliveries: overrides.deliveries ?? 0,
    trades: overrides.trades ?? 0,
    festivals: overrides.festivals ?? 0,
    incidentAt: overrides.incidentAt ?? null,
    age: overrides.age ?? 2,
    techOwned: overrides.techOwned ?? [],
    parcels: overrides.parcels ?? [0],
  })
}

describe('里程碑判定', () => {
  it('建筑类建成算、在建不算（升上来的 timber camp 同算伐木场）；第一车 / 第一笔交易到 1 就算；数量类差 1 不算、刚到算', () => {
    const site = siteOf('lumber-camp', START)
    const at = START + totalGameSecondsOf('lumber-camp')
    const wood = (amount: number): ResourceStock => ({ ...EMPTY_RESOURCES, wood: amount })
    expect({
      built: milestoneMet(specOf('lumber-camp'), facts({ seconds: at, sites: [site] })),
      upgraded: milestoneMet(
        specOf('lumber-camp'),
        facts({ seconds: at, sites: [siteOf('timber-camp', START)] }),
      ),
      underway: milestoneMet(specOf('lumber-camp'), facts({ seconds: at - 1, sites: [site] })),
      delivered0: milestoneMet(specOf('first-delivery'), facts({ seconds: at })),
      delivered1: milestoneMet(specOf('first-delivery'), facts({ seconds: at, deliveries: 1 })),
      traded1: milestoneMet(specOf('first-trade'), facts({ seconds: at, trades: 1 })),
      wood149: milestoneMet(specOf('wood-stock'), facts({ seconds: at, storage: wood(149) })),
      wood150: milestoneMet(specOf('wood-stock'), facts({ seconds: at, storage: wood(150) })),
    }).toEqual({
      built: true,
      upgraded: true,
      underway: false,
      delivered0: false,
      delivered1: true,
      traded1: true,
      wood149: false,
      wood150: true,
    })
  })

  it('数量类进度夹在目标上；建筑类与计数类是 null', () => {
    const at = START
    expect({
      under: milestoneProgressOf(specOf('wood-stock'), facts({ storage: { ...EMPTY_RESOURCES, wood: 40 } })),
      capped: milestoneProgressOf(specOf('wood-stock'), facts({ storage: { ...EMPTY_RESOURCES, wood: 200 } })),
      people: milestoneProgressOf(specOf('people-grown'), facts({ people: 5 })),
      building: milestoneProgressOf(specOf('lumber-camp'), facts()),
      delivery: milestoneProgressOf(specOf('first-delivery'), facts({ seconds: at })),
    }).toEqual({
      under: { current: 40, target: 150 },
      capped: { current: 150, target: 150 },
      people: { current: 5, target: 16 },
      building: null,
      delivery: null,
    })
  })

  it('winter-stock 只在冬 D1 判：份数够整冬算、差 1 不算、冬 D2 够也不算；份数只数勾选的口粮，熏鱼按 3 折', () => {
    const stock = (food: number, fish: number, smoked: number): ResourceStock => ({
      ...EMPTY_RESOURCES,
      food,
      fish,
      'smoked-fish': smoked,
    })
    // 4 人整冬要 60 份
    const enough = facts({ seconds: WINTER_D1 + START, people: 4, storage: stock(60, 0, 0) })
    const short = facts({ seconds: WINTER_D1 + START, people: 4, storage: stock(59, 0, 0) })
    const wrongDay = facts({ seconds: WINTER_D2 + START, people: 4, storage: stock(60, 0, 0) })
    // 鱼不勾就不算；熏鱼 1 条折 3 份
    const fishIgnored = facts({
      seconds: WINTER_D1 + START,
      people: 4,
      storage: stock(0, 100, 0),
      mealChoices: ['food'],
    })
    const smoked = facts({
      seconds: WINTER_D1 + START,
      people: 4,
      storage: stock(0, 0, 20),
      mealChoices: ['smoked-fish'],
    })
    expect({
      enough: milestoneMet(specOf('winter-stock'), enough),
      short: milestoneMet(specOf('winter-stock'), short),
      wrongDay: milestoneMet(specOf('winter-stock'), wrongDay),
      // 没人要喂（整冬的量是 0）不算备齐
      nobody: milestoneMet(specOf('winter-stock'), facts({ seconds: WINTER_D1 + START, storage: stock(60, 0, 0) })),
      fishIgnored: milestoneMet(specOf('winter-stock'), fishIgnored),
      smoked: milestoneMet(specOf('winter-stock'), smoked),
      progress: milestoneProgressOf(specOf('winter-stock'), short),
      stockParts: mealStockOf(stock(1, 2, 2), ALL_MEALS),
    }).toEqual({
      enough: true,
      short: false,
      wrongDay: false,
      nobody: false,
      fishIgnored: false,
      smoked: true,
      progress: { current: 59, target: 60 },
      stockParts: 1 + 2 + 2 * SMOKED_FISH_MEAL_VALUE,
    })
  })

  it('winter-clean 只在春 D1 判：冬天断过粮不算过，出事在入冬前 / 开春后不算事，开局第一天前面没有冬天不算过', () => {
    const met = (incidentAt: number | null, seconds: number): boolean =>
      milestoneMet(specOf('winter-clean'), facts({ seconds, incidentAt }))
    expect({
      firstDay: met(null, START),
      cleanWinter: met(null, NEXT_SPRING_D1 + START),
      starvedInWinter: met(WINTER_D1 + 3600, NEXT_SPRING_D1 + START),
      incidentBeforeWinter: met(WINTER_D1 - 3600, NEXT_SPRING_D1 + START),
      incidentAfterSpring: met(NEXT_SPRING_D1 + 3600, NEXT_SPRING_D1 + START),
      wrongDay: met(null, NEXT_SPRING_D1 + DAY + START),
      // 判定函数单独看：出事落在刚过去的那个冬天（含入冬那一刻）里就不算
      windowCheck: [
        winterCleanOf(WINTER_D1, NEXT_SPRING_D1),
        winterCleanOf(NEXT_SPRING_D1, NEXT_SPRING_D1),
      ],
    }).toEqual({
      firstDay: false,
      cleanWinter: true,
      starvedInWinter: false,
      incidentBeforeWinter: true,
      incidentAfterSpring: true,
      wrongDay: false,
      windowCheck: [false, true],
    })
  })

  it('grand-festival 数办成场次：0 场不算、1 场算，进度 0/1 到 1/1', () => {
    const spec = specOf('grand-festival')
    expect(milestoneMet(spec, facts({ festivals: 0 }))).toBe(false)
    expect(milestoneMet(spec, facts({ festivals: 1 }))).toBe(true)
    expect(milestoneProgressOf(spec, facts({ festivals: 1 }))).toEqual({
      current: 1,
      target: 1,
    })
  })

  it('AGE III 里程碑：new-land 需 land1 且第二块；石砖 40 / 工具 30 数量；石院居所建成；三张科技已买', () => {
    const at = 40 * DAY_GAME_SECONDS
    const stock = (brick: number, tools: number): ResourceStock => ({
      ...EMPTY_RESOURCES,
      brick,
      tools,
    })
    const stoneSite = siteOf('stone-residence', 0)
    const underway = siteOf('stone-residence', at)
    expect({
      landOnly: milestoneMet(specOf('new-land'), facts({ techOwned: ['land1'] })),
      parcelOnly: milestoneMet(specOf('new-land'), facts({ parcels: [0, 1] })),
      landOpen: milestoneMet(
        specOf('new-land'),
        facts({ techOwned: ['land1'], parcels: [0, 1] }),
      ),
      brick39: milestoneMet(specOf('brick-stock'), facts({ storage: stock(39, 0) })),
      brick40: milestoneMet(specOf('brick-stock'), facts({ storage: stock(40, 0) })),
      tool29: milestoneMet(specOf('tool-stock'), facts({ storage: stock(0, 29) })),
      tool30: milestoneMet(specOf('tool-stock'), facts({ storage: stock(0, 30) })),
      brickProgress: milestoneProgressOf(
        specOf('brick-stock'),
        facts({ storage: stock(100, 0) }),
      ),
      toolProgress: milestoneProgressOf(
        specOf('tool-stock'),
        facts({ storage: stock(0, 12) }),
      ),
      stoneUnderway: milestoneMet(specOf('stone-residence'), facts({ seconds: at, sites: [underway] })),
      stoneBuilt: milestoneMet(specOf('stone-residence'), facts({ seconds: at, sites: [stoneSite] })),
      bricks: milestoneMet(specOf('bricks'), facts({ techOwned: ['bricks'] })),
      toolForge: milestoneMet(specOf('tool-forge'), facts({ techOwned: ['tool-forge'] })),
      machinery: milestoneMet(specOf('machinery'), facts({ techOwned: ['machinery'] })),
      none: milestoneMet(specOf('machinery'), facts()),
    }).toEqual({
      landOnly: false,
      parcelOnly: false,
      landOpen: true,
      brick39: false,
      brick40: true,
      tool29: false,
      tool30: true,
      brickProgress: { current: 40, target: 40 },
      toolProgress: { current: 12, target: 30 },
      stoneUnderway: false,
      stoneBuilt: true,
      bricks: true,
      toolForge: true,
      machinery: true,
      none: false,
    })
  })

  it('nextMilestoneOf：AGE I 跳过 AGE II 的、按表序取头一条、全达成是 null', () => {
    const age1 = MILESTONE_SPECS.filter((spec) => spec.age === 1).map((spec) => spec.id)
    const all = MILESTONE_SPECS.map((spec) => spec.id)
    expect({
      fresh: nextMilestoneOf(new Set(), 1)?.id,
      skipped: nextMilestoneOf(new Set(['lumber-camp', 'first-delivery']), 1)?.id,
      ageIgnoresAgeII: nextMilestoneOf(new Set(age1), 1),
      ageTwoSeesRest: nextMilestoneOf(new Set(age1), 2)?.id,
      allDone: nextMilestoneOf(new Set(all), 2),
    }).toEqual({
      fresh: 'lumber-camp',
      skipped: 'quarry',
      ageIgnoresAgeII: null,
      ageTwoSeesRest: 'sawmill',
      allDone: null,
    })
  })
})
