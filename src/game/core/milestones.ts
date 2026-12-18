/**
 * 里程碑：判定、进度与目标条、镇志清单的选条。
 *
 * 判定是一张 `Record<MilestoneId, …>` 的表（`JUDGES`），表里加一条而没写判定，类型检查就报。
 * 数量类的读数住 `COUNTERS`，判定与进度共用一份。日历类的两条按「窗口」判：
 * `winter-stock` 只在冬 D1 判、`winter-clean` 只在春 D1 判，窗口是一整天。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  DAY_GAME_SECONDS,
  DAYS_PER_SEASON,
  MILESTONE_SPECS,
  type MilestoneId,
  type MilestoneSpec,
  type TechId,
} from '@src/game/core/balance'
import { stageAt, type BuildSite, type PlaceableBuilding } from '@src/game/core/construction'
import { MEAL_VALUE, winterConsumptionOf, type MealKind } from '@src/game/core/consumption'
import { calendarAt, type GameCalendar } from '@src/game/core/gameTime'
import type { ResourceStock } from '@src/game/core/resources'

/** 判定里程碑要的世界读数：系统与视图每帧各收一次 */
export interface MilestoneFacts {
  readonly seconds: number
  /** 已建成建筑的 id，一座一条 */
  readonly finished: readonly PlaceableBuilding[]
  /** 仓储合计（营地 + 仓库） */
  readonly storage: ResourceStock
  readonly people: number
  /** 仓储里的口粮份数：只数勾选的，熏鱼按价值折 */
  readonly meals: number
  /** 整冬要的口粮份数 */
  readonly winterNeed: number
  /** 刚过去的那个冬天是这一局过下来的，而且没出过事 */
  readonly winterClean: boolean
  readonly deliveries: number
  readonly trades: number
  /** 办成的节庆场次 */
  readonly festivals: number
  readonly calendar: GameCalendar
  /** 已买下的科技 id */
  readonly techOwned: readonly TechId[]
  /** 已解锁的地块号（0 = 主岛） */
  readonly parcels: readonly number[]
}

/** 能数进度的目标：当前 / 目标 */
export interface MilestoneProgress {
  readonly current: number
  readonly target: number
}

/** 一张里程碑的规格：id 收窄到表里的字面量，判定表按它查 */
export type MilestoneRef = MilestoneSpec & { readonly id: MilestoneId }

/** 收读数：`storage` 传营地 + 仓库的合计 */
export function milestoneFactsOf(input: {
  readonly seconds: number
  readonly sites: readonly BuildSite[]
  readonly storage: ResourceStock
  readonly people: number
  readonly mealChoices: readonly MealKind[]
  readonly deliveries: number
  readonly trades: number
  readonly festivals: number
  readonly incidentAt: number | null
  readonly age: number
  readonly techOwned: readonly TechId[]
  readonly parcels: readonly number[]
}): MilestoneFacts {
  return {
    seconds: input.seconds,
    finished: input.sites
      .filter((site) => stageAt(site, input.seconds) === 'finished')
      .map((site) => site.building),
    storage: input.storage,
    people: input.people,
    meals: mealStockOf(input.storage, input.mealChoices),
    // 口粮份数与建筑数无关（只影响木石），建筑数传 0
    winterNeed: winterConsumptionOf(input.people, 0, DAYS_PER_SEASON, input.age).meals,
    winterClean: winterCleanOf(input.incidentAt, input.seconds),
    deliveries: input.deliveries,
    trades: input.trades,
    festivals: input.festivals,
    calendar: calendarAt(input.seconds),
    techOwned: input.techOwned,
    parcels: input.parcels,
  }
}

/** 仓储里的口粮份数：只数勾选的种类，熏鱼按 `MEAL_VALUE` 折 */
export function mealStockOf(storage: ResourceStock, choices: readonly MealKind[]): number {
  return choices.reduce((total, kind) => total + storage[kind] * MEAL_VALUE[kind], 0)
}

/** 刚过去的那个冬天算不算平安过冬：`now` 所在那一天的零点往前一季 */
export function winterCleanOf(incidentAt: number | null, now: number): boolean {
  const springStart = Math.floor(now / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
  const winterStart = springStart - DAYS_PER_SEASON * DAY_GAME_SECONDS
  // 开局第一天也是春 D1，它前面没有冬天，不算过
  if (winterStart < 0) return false
  return incidentAt === null || incidentAt < winterStart || incidentAt >= springStart
}

/** 数量类里程碑的读数表：判定与进度共用 */
const COUNTERS: Partial<Record<MilestoneId, (facts: MilestoneFacts) => number>> = {
  'wood-stock': (facts) => facts.storage.wood,
  'plank-stock': (facts) => facts.storage.plank,
  'smoked-stock': (facts) => facts.storage['smoked-fish'],
  'people-grown': (facts) => facts.people,
  'coin-purse': (facts) => facts.storage.coin,
  'grand-festival': (facts) => facts.festivals,
  'brick-stock': (facts) => facts.storage.brick,
  'tool-stock': (facts) => facts.storage.tools,
}

/** 已建成里有这一种建筑 */
const built = (facts: MilestoneFacts, building: PlaceableBuilding): boolean =>
  facts.finished.includes(building)

/** 数量类：读数到门槛算 */
const counted = (facts: MilestoneFacts, spec: MilestoneRef): boolean => {
  const counter = COUNTERS[spec.id]
  return counter !== undefined && spec.target !== undefined && counter(facts) >= spec.target
}

/** 每张里程碑的判定：表里加一条而没写判定，类型检查就报 */
const JUDGES: Record<MilestoneId, (facts: MilestoneFacts, spec: MilestoneRef) => boolean> = {
  // timber camp 是伐木场升上来的，同算一座伐木场
  'lumber-camp': (facts) => built(facts, 'lumber-camp') || built(facts, 'timber-camp'),
  'first-delivery': (facts) => facts.deliveries >= 1,
  quarry: (facts) => built(facts, 'quarry') || built(facts, 'stone-yard'),
  fishery: (facts) => built(facts, 'fishery'),
  plantation: (facts) => built(facts, 'plantation'),
  warehouse: (facts) => built(facts, 'warehouse'),
  residence: (facts) => built(facts, 'residence') || built(facts, 'stone-residence'),
  'wood-stock': counted,
  // 冬 D1 一整天：份数够整冬就算（没人要喂不算）
  'winter-stock': (facts) =>
    facts.calendar.season === 'winter' &&
    facts.calendar.day === 1 &&
    facts.winterNeed > 0 &&
    facts.meals >= facts.winterNeed,
  // 春 D1 一整天：刚过去的那个冬天要过下来且没出过事
  'winter-clean': (facts) =>
    facts.calendar.season === 'spring' && facts.calendar.day === 1 && facts.winterClean,
  sawmill: (facts) => built(facts, 'sawmill'),
  smokehouse: (facts) => built(facts, 'smokehouse'),
  'first-trade': (facts) => facts.trades >= 1,
  'plank-stock': counted,
  'smoked-stock': counted,
  'people-grown': counted,
  'coin-purse': counted,
  'grand-festival': counted,
  'new-land': (facts) => facts.techOwned.includes('land1') && facts.parcels.length > 1,
  'migrant-camp': (facts) => built(facts, 'migrant-camp'),
  'clay-pit': (facts) => built(facts, 'clay-pit'),
  'iron-mine': (facts) => built(facts, 'iron-mine'),
  'brick-kiln': (facts) => built(facts, 'brick-kiln'),
  workshop: (facts) => built(facts, 'workshop'),
  'brick-stock': counted,
  'tool-stock': counted,
  'stone-residence': (facts) => built(facts, 'stone-residence'),
  machinery: (facts) => facts.techOwned.includes('machinery'),
}

/** 一条里程碑此刻达没达成 */
export function milestoneMet(spec: MilestoneRef, facts: MilestoneFacts): boolean {
  return JUDGES[spec.id](facts, spec)
}

/** 目标条的进度：数量类的给「当前 / 目标」，其余是 null */
export function milestoneProgressOf(
  spec: MilestoneRef,
  facts: MilestoneFacts,
): MilestoneProgress | null {
  const counter = COUNTERS[spec.id]
  if (counter !== undefined && spec.target !== undefined) {
    return { current: Math.floor(Math.min(counter(facts), spec.target)), target: spec.target }
  }
  if (spec.id === 'winter-stock') {
    return {
      current: Math.floor(Math.min(facts.meals, facts.winterNeed)),
      target: Math.floor(facts.winterNeed),
    }
  }
  return null
}

/** 目标条该显示哪一条：没达成里 `age` 不超过当前纪元的头一条；没有是 null */
export function nextMilestoneOf(done: ReadonlySet<MilestoneId>, age: number): MilestoneRef | null {
  return MILESTONE_SPECS.find((spec) => spec.age <= age && !done.has(spec.id)) ?? null
}

/**
 * 镇志清单的选条：当前 age 全列 + 上一 age 没达成的顺延排头（表序即引导顺序），
 * 达成的过去 age 归档不出。计数从返回的清单上数，与清单同源。
 */
export function chronicleListOf<
  T extends { readonly age: number; readonly at: number | null },
>(entries: readonly T[], age: number): T[] {
  return entries.filter((entry) => entry.age === age || (entry.age < age && entry.at === null))
}
