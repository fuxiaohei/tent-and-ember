/**
 * 游戏世界：一台 `Runtime` + 宿主输入 + 只读快照。
 *
 * 页面只跟三样打交道：`input` 往字段里填、`tick()` 每帧跑一次、`view()` 读快照。
 * 世界不认识 three / DOM / Solid。
 */
import { Runtime, type FrameFailure, type FrameSummary, type Resource } from '@src/ecs'
import type { Result } from '@src/ecs'
import {
  buildingSerialOf,
  campUpgradeBlock,
  greatCampUpgradeBlock,
  housingOf,
  isCampBuilding,
  jobSlotsOf,
  lumberUpgradeBlock,
  progressAt,
  stageAt,
  storageCapacityOf,
  type BuildSite,
  type PlaceableBuilding,
  type SiteStage,
  type UpgradeBlock,
} from '@src/game/core/construction'
import {
  DAY_GAME_SECONDS,
  DEFAULT_PLANTATION_CROP,
  DEFAULT_RESOURCES,
  FESTIVAL_END_HOUR,
  FESTIVAL_HOUR,
  GATHER_CAPACITY,
  GUEST_WAIT_GAME_SECONDS,
  MILESTONE_SPECS,
  MOOD_BASE,
  SAWMILL_RAW_CAPACITY,
  SMOKEHOUSE_RAW_CAPACITY,
  TRADE_SPECS,
  VILLAGER_MEAL_SETTLE_GAME_SECONDS,
  workHoursOf,
  type MilestoneId,
  type PopulationCount,
  type TechId,
  TERRAIN_PROFILES,
  type TerrainKind,
  type TraitId,
} from '@src/game/core/balance'
import {
  DEFAULT_SPEED,
  calendarAt,
  clockAt,
  festivalDeadlineAt,
  festivalOf,
  isWorkHour,
  marketRateAt,
  nextFestivalAt,
  winterDaysLeftAt,
  type FestivalId,
  type GameClock,
  type GameSpeed,
} from '@src/game/core/gameTime'
import { fuelRateOf, omenOf, omenSeasonOf, type Omen } from '@src/game/core/omen'
import { isFrozenSeason, type SeasonKind } from '@src/game/core/season'
import {
  decodeLocalKey,
  localKey,
  sameCoord,
  tileKey,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { caravanPostOf } from '@src/game/core/hex/caravanPost'
import { shortestWalk } from '@src/game/core/hex/reach'
import { caravanVisitAt, type CaravanStage } from '@src/game/core/caravan'
import { buyOfferOf, orderPoolOf, tradeOfferOf, tradeOrdersOf, tradableLotsOf } from '@src/game/core/trade'
import { roadTo, withLinks } from '@src/game/core/hex/roads'
import { SAVE_VERSION, terrainKindOf, type GameSave } from '@src/game/core/save'
import {
  EMPTY_MEAL_TALLY,
  dailyConsumptionOf,
  normalizeMealChoices,
  winterConsumptionOf,
  type DailyConsumption,
  type MealKind,
  type MealTally,
} from '@src/game/core/consumption'
import {
  age2Unlocks,
  experienceCapOf,
  experienceViewOf,
  initialExperience,
  type ExperienceView,
} from '@src/game/core/experience'
import {
  milestoneFactsOf,
  milestoneProgressOf,
  nextMilestoneOf,
  type MilestoneProgress,
} from '@src/game/core/milestones'
import type { BuildingId, CropId } from '@src/game/core/hex/specimens'
import { cartProgressAt } from '@src/game/core/hex/delivery'
import { buildFish, type FishStock } from '@src/game/core/hex/fish'
import {
  cropChoicesOf,
  farmFieldViews,
  type FarmFieldView,
  type PlantationFarm,
} from '@src/game/core/farm'
import {
  GATHER_SPECS,
  isHarvestExhausted,
  isHarvestFull,
  type SiteHarvest,
} from '@src/game/core/hex/harvest'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildMapProps, type MapProps } from '@src/game/core/hex/props'
import type { RoadLink } from '@src/game/core/hex/roads'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import { buildTileMap, type TileMap } from '@src/game/core/hex/tiles'
import { buildCovers } from '@src/game/core/hex/trees'
import {
  addStock,
  EMPTY_RESOURCES,
  FLAT_TRENDS,
  storageTotal,
  type ResourceKind,
  type ResourceStock,
  type TrendStates,
} from '@src/game/core/resources'
import {
  homeDoor,
  homeSpots,
  traitOf,
  villagersOutAt,
  type HomeSpots,
  type Villager,
} from '@src/game/core/villagers'
import type { Petition, PetitionWish } from '@src/game/core/petition'
import {
  Carts,
  Caravan,
  CaravanPost,
  Chronicle,
  Consumption,
  Experience,
  Festival,
  Fish,
  Grid,
  Harvests,
  HostInput,
  MealPlan,
  MoodQueue,
  Orders,
  Petitions,
  Plantations,
  Plantings,
  Props,
  Roads,
  Sawmills,
  Sites,
  Smokehouses,
  Storage,
  Tech,
  Tiles,
  Time,
  Villagers,
  Arrivals,
  type CaravanPostSpot,
  type ArrivalsState,
  type ChronicleEvent,
  type ChronicleState,
  type ConsumptionState,
  type FestivalState,
  type HostInputState,
  type OrdersState,
  type PetitionState,
  type StoreState,
  type TechState,
} from '@src/game/world/schema'
import { plantingMatureSeconds } from '@src/game/core/planting'
import { gameSchedule } from '@src/game/world/systems'

/** 空名单 / 空位表：交回同一份，场景层按引用比较 */
const NO_VILLAGERS: readonly Villager[] = []
const NO_SPOTS: readonly HomeSpots[] = []

/** 空镇志：旧档没有 `chronicle` 字段时按它读 */
const EMPTY_CHRONICLE: ChronicleState = {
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

/** 没有节庆记录：旧档没确认过、没办过 */
const EMPTY_FESTIVAL: FestivalState = { confirmedFor: null, lastFestivalAt: null, lastResult: null }

/** 没有请愿：旧档没愿望、没定节点、没了结过 */
const EMPTY_PETITION: PetitionState = { current: null, nextAt: null, last: null }

/** 没有订单：本次来访还没摇过 / 不在来访 */
const EMPTY_ORDERS: OrdersState = { orders: [], done: [] }

/** 一座生产建筑的采集读值：采的是什么、目标格、还剩多少、场里存了多少 */
export interface HarvestView {
  readonly camp: TileCoord
  /** 采出来的资源：木头 / 石头（界面按它选图标） */
  readonly resource: ResourceKind
  readonly target: TileCoord | null
  /** 目标格还剩多少点（向下取整） */
  readonly remaining: number
  /** 场里存了多少点，带小数 */
  readonly stored: number
  readonly capacity: number
  readonly full: boolean
  /** 这一带已经采空了：木 / 石不会再生，挑不到目标就是没得采（渔场会回补，恒为 false） */
  readonly exhausted: boolean
}

/** 一座能收货的仓储：营地或仓库 */
export interface StoreView {
  readonly coord: TileCoord
  readonly building: 'base-camp' | 'grand-camp' | 'great-camp' | 'warehouse'
  readonly stock: ResourceStock
  readonly capacity: number
  readonly total: number
}

/** 种植园的田里在采哪一块、场里存了多少食物 */
export interface FarmView {
  /** 这一片现在种的是什么作物 */
  readonly crop: CropId
  /** 这座园现在能选的作物：买下 Corn 科技后才有玉米 */
  readonly cropChoices: readonly CropId[]
  /** 正在采的田；null = 没在采 */
  readonly target: TileCoord | null
  readonly harvesting: boolean
  readonly stored: number
  readonly capacity: number
  readonly full: boolean
}

/** 加工建筑的一条原料仓读值 */
export interface RawSlotView {
  readonly kind: ResourceKind
  readonly stored: number
  readonly capacity: number
}

/** 加工建筑（锯木厂 / 熏鱼坊）的原料仓与产品仓读值 */
export interface ProcessView {
  /** 产品是哪种资源：锯木厂木板、熏鱼坊熏鱼 */
  readonly product: ResourceKind
  /** 原料仓各条：锯木厂一条木头，熏鱼坊木头 + 鱼 */
  readonly raws: readonly RawSlotView[]
  readonly stored: number
  readonly capacity: number
  readonly full: boolean
}

/** 推车走到哪儿：世界算好进度，场景只管按它插值 */
export interface CartView {
  readonly load: number
  /** 这一趟送到哪一格 */
  readonly dest: TileCoord
  /** 当前这一段走了多少，0~1 */
  readonly phase: number
  /** true = 卸完货往回走 */
  readonly returning: boolean
}

/** 商队行程的读数：场景按 `stage` + `progress` 摆队形，UI 按 `stage` 判气泡 */
export interface CaravanView {
  readonly stage: CaravanStage
  readonly target: TileCoord
  /** 路线：出现点 → 落脚格（含两端） */
  readonly route: readonly TileCoord[]
  /** 沿路线的行程进度 0~1：去程涨、回程落 */
  readonly progress: number
}

/** 一格正在长的幼林：在哪个格子、长到几成 */
export interface PlantingView {
  readonly coord: TileCoord
  /** 0~1：已经长的生长期秒 / 这一格成熟要的秒数 */
  readonly progress: number
}

/** 一行卖单的读值：步长、当次价与当前库存能卖几个整步 */
export interface TradeOfferView {
  readonly kind: ResourceKind
  readonly lot: number
  /** 一步换多少金币 */
  readonly price: number
  /** 库存能凑出几个整步（余数不算） */
  readonly max: number
}

/** 一行买入单的读值：步长与一步的价 */
export interface BuyOfferView {
  readonly kind: ResourceKind
  readonly lot: number
  /** 一步多少金币 */
  readonly price: number
}

/** 一行订单的读值：一组货的一口价收购单，交割过挂 ✓ */
export interface OrderView {
  readonly items: readonly { readonly kind: ResourceKind; readonly units: number }[]
  /** 一口价给多少金币 */
  readonly coins: number
  /** 已交割 */
  readonly done: boolean
}

/** 科技：已买下的 id 按买下顺序；科技区只显示还没买的那几张 */
export interface TechView {
  readonly owned: readonly TechId[]
}

/** 交易的读值：能不能卖 + 本次来访的可卖清单 */
export interface TradeView {
  /** 锁因：`null` = 可成交（商队歇脚 ~ 起身离开，与金币 bubble 同一段） */
  readonly reason: 'no-market' | 'no-caravan' | null
  /** 本次来访的清单：dock 打开就有几行 */
  readonly offer: readonly TradeOfferView[]
  /** 本次来访的订单：交易下方、科技上方一块，两页共用 */
  readonly orders: readonly OrderView[]
  /** 买入页的四行：价 = 卖价上限 × 2 + 1 */
  readonly buy: readonly BuyOfferView[]
  /** 全城仓储空位（各仓储容量合计 − 货物合计）：买入整单放不放得下 */
  readonly freeSpace: number
  /** Trade Dock 下方的科技 */
  readonly tech: TechView
}

/** 场景要画的一座建筑：在哪一格、画到哪一步 */
export interface SiteView extends BuildSite {
  readonly stage: SiteStage
  /** 建造进度 0~1（两段合起来算） */
  readonly progress: number
  /** 已经在动工：岗位满员且到岗时刻已到。场景据此让人出来干活 */
  readonly working: boolean
  /** 现在在不在这一座的工作时段里：工人出没 / 采集动作按它，不跟全村作息 */
  readonly workNow: boolean
  /** 伐木场升级成 timber camp 卡在哪一项：`null` = 可以升级；没解锁科技时不带这一项 */
  readonly lumberUpgrade?: UpgradeBlock
  /** 建成的伐木场带采集读值；别的建筑没有 */
  readonly harvest?: HarvestView
  /** 建成的种植园带田与库存读值 */
  readonly farm?: FarmView
  /** 建成的锯木厂 / 熏鱼坊带加工读值 */
  readonly process?: ProcessView
  /** 有车在路上的伐木场带这一项；场景按它摆推车的人 */
  readonly cart?: CartView
}

/** 人口消耗读值：最近一餐的时点与结果 */
export interface MealView extends MealTally {
  readonly at: number
}

/** 世界快照：HUD / 场景只读这一份 */
/** 小镇消耗预估：每天多少、过冬还要多少 */
export interface TownView {
  /** 当前季节一整天的消耗：口粮按份、木含维护与冬季柴火、石是维护 */
  readonly daily: DailyConsumption
  /** 从今天算起冬天还剩几天（不在冬天按整冬 5 天） */
  readonly winterDays: number
  /** 这些天按冬季速率算的过冬总量 */
  readonly winter: DailyConsumption
}

/** 目标条的读数：还没放营地 / 下一条里程碑 / 本纪元的收尾句 */
export type GoalView =
  | { readonly kind: 'camp' }
  | { readonly kind: 'founded' }
  | {
      readonly kind: 'milestone'
      readonly id: MilestoneId
      readonly xp: number
      readonly progress: MilestoneProgress | null
    }
  | { readonly kind: 'age'; readonly progress: MilestoneProgress }

/** 镇志面板的读数：全部里程碑按表序，没达成的 `at` 是 null */
export interface ChronicleView {
  readonly entries: readonly {
    readonly id: MilestoneId
    readonly age: number
    readonly xp: number
    readonly at: number | null
  }[]
  /** 大事记：离乡 / 迁入，时间正序 */
  readonly events: readonly ChronicleEvent[]
}

/** 建镇总结读数：升级即建镇，数字随镇况现算 */
export interface FoundedView {
  readonly at: number
  /** 建镇是开局第几天（1 起） */
  readonly days: number
  readonly population: number
  /** 建筑按同一种计数（含在建） */
  readonly buildings: readonly { readonly building: BuildingId; readonly count: number }[]
  readonly tradeValue: number
  readonly festivals: number
  readonly departures: number
}

/** 门外的客人：`walking` 还在路上（`progress` 0~1），`waiting` 在中心门口等答复 */
export interface GuestView {
  readonly phase: 'walking' | 'waiting'
  readonly progress: number
  /** 入口点 → 中心的路线（含两端） */
  readonly route: readonly TileCoord[]
  /** 中心主格 */
  readonly center: TileCoord
  /** 中心门口的世界坐标：等人站位从这里散开 */
  readonly door: { readonly x: number; readonly z: number }
  /** 答复截止时刻（到场 + `GUEST_WAIT_GAME_SECONDS`） */
  readonly deadline: number
  readonly people: readonly {
    readonly name: string
    readonly seed: number
    readonly trait: TraitId
  }[]
}

/** 门外客人的读数：还在路上给进度，到场给门口站位与截止时刻 */
function guestViewOf(
  arrivals: ArrivalsState | null,
  sites: readonly BuildSite[],
  now: number,
): GuestView | null {
  if (arrivals === null) return null
  const camp = sites.find((site) => isCampBuilding(site.building))
  if (camp === undefined) return null
  const walking = now < arrivals.arriveAt
  const span = arrivals.arriveAt - arrivals.departAt
  return {
    phase: walking ? 'walking' : 'waiting',
    progress: walking ? Math.min(1, Math.max(0, (now - arrivals.departAt) / (span || 1))) : 1,
    route: arrivals.route,
    center: camp.coord,
    door: homeDoor(camp.coord, camp.building, camp.annexes),
    deadline: arrivals.arriveAt + GUEST_WAIT_GAME_SECONDS,
    people: arrivals.people.map((person) => ({ ...person, trait: traitOf(person.seed) })),
  }
}

/** 一座住处的住户读数：大营两格按主格一条 */
export interface HomeOccupancy {
  readonly coord: TileCoord
  readonly building: BuildingId
  /** 建筑编号（同系按落位顺序 1 起）；唯一建筑不带 */
  readonly serial?: number
  readonly residents: number
  readonly capacity: number
}

/** 建筑按种类计数：同一种计一座，顺序按落位先后 */
function buildingCountsOf(
  sites: readonly BuildSite[],
): readonly { readonly building: BuildingId; readonly count: number }[] {
  const counts = new Map<BuildingId, number>()
  for (const site of sites) counts.set(site.building, (counts.get(site.building) ?? 0) + 1)
  return [...counts].map(([building, count]) => ({ building, count }))
}

/** 住处占位：每座住处住几人 / 空几位；按 `(col, row)` 升序，现算不入档 */
function homesOf(
  sites: readonly BuildSite[],
  villagers: readonly Villager[],
): readonly HomeOccupancy[] {
  return sites
    .filter((site) => housingOf(site.building) > 0)
    .map((site) => {
      const serial = buildingSerialOf(sites, site.coord)
      return {
        coord: site.coord,
        building: site.building,
        residents: villagers.filter((villager) => sameCoord(villager.home, site.coord)).length,
        capacity: housingOf(site.building),
        ...(serial === null ? {} : { serial }),
      }
    })
    .sort((a, b) => a.coord.col - b.coord.col || a.coord.row - b.coord.row)
}

/** 选中那个人的名片读数：名字、外貌、心情、住处与工作地（坐标、建筑与编号都带） */
export interface SelectedVillagerView {
  readonly id: number
  readonly name: string
  readonly seed: number
  readonly mood: number
  readonly home: { readonly coord: TileCoord; readonly building: BuildingId; readonly serial?: number }
  readonly workplace: {
    readonly coord: TileCoord
    readonly building: BuildingId
    readonly serial?: number
  } | null
  /** 这个人提的愿望（还在等的那条）；没提是 `null` */
  readonly wish: PetitionWish | null
}

/**
 * 名片读数：`id` 是 `HostInput.selectVillager`；人不在了 / 没选中交回 `null`，
 * 住处或工作地找不到建筑时也交回 `null`（正常不会发生）。
 */
export function selectedVillagerOf(
  villagers: readonly Villager[],
  sites: readonly { readonly coord: TileCoord; readonly building: BuildingId }[],
  id: number | null,
  petition: Petition | null = null,
): SelectedVillagerView | null {
  if (id === null) return null
  const villager = villagers.find((each) => each.id === id)
  if (villager === undefined) return null
  const home = sites.find((site) => sameCoord(site.coord, villager.home))
  if (home === undefined) return null
  /** 愿望是他提的才带上 */
  const wish = petition !== null && petition.villagerId === villager.id ? petition : null
  /** 建筑读数：坐标、建筑与编号（唯一建筑不带） */
  const refOf = (
    coord: TileCoord,
    building: BuildingId,
  ): { coord: TileCoord; building: BuildingId; serial?: number } => {
    const serial = buildingSerialOf(sites, coord)
    return { coord, building, ...(serial === null ? {} : { serial }) }
  }
  if (villager.workplace === null) {
    return {
      id: villager.id,
      name: villager.name,
      seed: villager.seed,
      mood: villager.mood,
      home: refOf(villager.home, home.building),
      workplace: null,
      wish,
    }
  }
  const work = sites.find((site) => sameCoord(site.coord, villager.workplace))
  if (work === undefined) return null
  return {
    id: villager.id,
    name: villager.name,
    seed: villager.seed,
    mood: villager.mood,
    home: refOf(villager.home, home.building),
    workplace: refOf(villager.workplace, work.building),
    wish,
  }
}

/** 节庆读数：今年的节、确认状态、这一场的结果与在席状态 */
export interface FestivalView {
  readonly id: FestivalId
  readonly at: number
  /** 这一场已经确认（资源已扣） */
  readonly confirmed: boolean
  /** 确认窗口开着：AGE II 起、且没过截止 */
  readonly open: boolean
  readonly result: 'grand' | 'missed' | null
  /** 现在是不是在席（节日 18:00~00:00，且确认过） */
  readonly holding: boolean
}

/** 年景读数：今年的年景、属于哪一季、当前季生没生效 */
export interface OmenView {
  readonly id: Omen
  readonly season: SeasonKind
  readonly active: boolean
}

/** 请愿读数：这条愿望的人、想要什么、到什么时候为止 */
export interface PetitionView extends PetitionWish {
  readonly villagerId: number
  /** 提的人的名字；人不在了是空串 */
  readonly name: string
  readonly raisedAt: number
  readonly dueAt: number
  /** 还剩多少游戏秒到期 */
  readonly left: number
  /** `null` = 还在等；`done` / `fall` = 已了结（显示收起） */
  readonly result: 'done' | 'fall' | null
}

export interface WorldView {
  /** 游戏总秒数 */
  readonly seconds: number
  /** 当前倍率 */
  readonly speed: GameSpeed
  /** 当天的时钟读数 */
  readonly clock: GameClock
  /** 地图形状 */
  readonly grid: MapShape
  /** 坐标 → 格子信息 */
  readonly tiles: TileMap
  /** 树与石头的位置 */
  readonly props: MapProps
  /** 每格鱼的储量：cap / current */
  readonly fish: ReadonlyMap<string, FishStock>
  /** 已经落下的建筑 */
  readonly sites: readonly SiteView[]
  /** 商队出现点那格旗标：市场落下时挑定，没市场是 `null` */
  readonly caravanPost: TileCoord | null
  /** 当次来访：不在场是 `null`（空窗 / 没市场） */
  readonly caravan: CaravanView | null
  /** 交易：锁因与本次来访的可卖清单 */
  readonly trade: TradeView
  /** 正在长的幼林：场景用不到（树已经摆进 props），地块卡读进度 */
  readonly plantings: readonly PlantingView[]
  /** 已经种下的莓果田：场景画田、地块卡读茬口 */
  readonly fields: readonly FarmFieldView[]
  /** 种植园预留的六格（含还没种的）：建筑不能再落上去 */
  readonly fieldSlots: readonly TileCoord[]
  /** 已经铺出来的土路 */
  readonly roads: readonly RoadLink[]
  /** 居民：营地建成后一次长齐，工作地以后由岗位系统改 */
  readonly villagers: readonly Villager[]
  /** 每座住址周围能站的空位；没人时为空 */
  readonly villageSpots: readonly HomeSpots[]
  /** 住处占位：每座住处住几人 / 空几位（大营两格按主格一条） */
  readonly homes: readonly HomeOccupancy[]
  /** 门外的客人：`null` = 门口没人 */
  readonly guests: GuestView | null
  /** 人口栏读的三个数 */
  readonly population: PopulationCount
  /** 这会儿人该不该在外面：08:00~18:00；夜里人在屋里，人口照算 */
  readonly villagersOut: boolean
  /** 最近一餐吃了多少、缺多少；界面按它提示 */
  readonly meal: MealView
  /** 小镇只吃哪几种口粮：Town 面板按它勾选 */
  readonly mealChoices: readonly MealKind[]
  /** 小镇消耗预估：Town 面板的 Consumption 块 */
  readonly town: TownView
  /** 经验条读数：当前值 / 当前上限 / 总最大值 / 当前纪元 */
  readonly experience: ExperienceView
  /** 目标条读数：还没放营地 / 下一条里程碑 / 本纪元的收尾句 / 建镇后的镇志 */
  readonly goal: GoalView
  readonly festival: FestivalView
  /** 年景：今年摇到哪条、属于哪一季、当前季生没生效（现算） */
  readonly omen: OmenView
  /** 当前 / 最近这条愿望：没有愿望且没有了结过是 `null` */
  readonly petition: PetitionView | null
  /** 镇志面板读数：全部里程碑按表序，没达成的 `at` 是 null */
  readonly chronicle: ChronicleView
  /** 已建镇：总结弹框的数字；还没建镇是 `null` */
  readonly founded: FoundedView | null
  /** 选中那个人的名片读数：没选中 / 人不在了是 `null` */
  readonly selectedVillager: SelectedVillagerView | null
  /** 营地升级成 grand camp 卡在哪一项：`null` = 条件齐了（经验到顶 + 付得起 + 有附属格空位） */
  readonly campUpgrade: UpgradeBlock
  /** 大营建镇成 3 格大帐卡在哪一项：`null` = 条件齐了；没大营时恒为 `no-annex` */
  readonly greatCampUpgrade: UpgradeBlock
  /** 所有仓储的合计：资源栏数字用 */
  readonly storage: ResourceStock
  /** 每种资源的趋势方向：整点采样结算，资源栏符号用 */
  readonly resourceTrends: TrendStates
  /** 营地带工地就有一条，仓库落下就有一条 */
  readonly stores: readonly StoreView[]
}

export interface GameWorldOptions {
  /** 地图帧：形状在这个尺寸里生成 */
  readonly frame: TileFrame
  /** 地图种子，缺省固定值 */
  readonly seed?: number
  /** 开局游戏秒数，缺省 0 */
  readonly startSeconds?: number
  /** 开局仓储，缺省 `DEFAULT_RESOURCES`（`?resource=` 从这里进来） */
  readonly resources?: ResourceStock
  /** 地图名字，进存档用 */
  readonly name?: string
  /** 存档开局：给了就按它恢复，种子 / 时间 / 状态都以存档为准 */
  readonly save?: GameSave
  /** 地形档，缺省标准；存档开局以存档为准 */
  readonly terrain?: TerrainKind
}

export interface GameWorld {
  /** 宿主输入：页面只往字段里填，不直接写世界 */
  readonly input: HostInputState
  /** 跑一帧 */
  tick(): Result<FrameSummary, FrameFailure>
  /** 只读快照：世界没动时返回同一个对象 */
  view(): WorldView
  /** 持久化快照：静态地形不进存档，照种子重建 */
  save(): GameSave
}

/** 采集状态 → 读模型：剩多少、满没满、这一带有没采空 */
function harvestViewOf(harvest: SiteHarvest, building: PlaceableBuilding): HarvestView {
  const spec = GATHER_SPECS[building]
  return {
    camp: harvest.camp,
    resource: spec?.resource ?? 'wood',
    target: harvest.target,
    remaining:
      harvest.target === null
        ? 0
        : Math.max(0, Math.floor(harvest.targetAmount - harvest.taken)),
    stored: harvest.stored,
    capacity: GATHER_CAPACITY,
    full: isHarvestFull(harvest),
    exhausted: spec !== undefined && isHarvestExhausted(spec, harvest),
  }
}

export function createGameWorld(options: GameWorldOptions): GameWorld {
  const input: HostInputState = { realSeconds: 0 }
  const saved = options.save
  const name = saved?.name ?? options.name ?? ''
  const grid = shapeMap(options.frame, saved?.seed ?? options.seed)
  /** 地形档：存档优先（认不出回标准），新局看 `options.terrain` */
  const terrainKind = terrainKindOf(saved === undefined ? options.terrain : saved.terrain)
  const terrain = buildTerrain(grid.frame, grid.inside, grid.seed, TERRAIN_PROFILES[terrainKind])
  const covers = buildCovers(terrain, grid.seed)
  /** 种子生成的格子底表：存档的 `cleared` 与它对差 */
  const baseTiles = buildTileMap(grid.frame, terrain, covers)
  let tiles = baseTiles
  for (const key of saved?.cleared ?? []) {
    tiles = tiles.withoutElement(decodeLocalKey(grid.frame, key))
  }
  const props = saved?.props ?? buildMapProps(terrain, grid.seed, covers)
  const fish: ReadonlyMap<string, FishStock> =
    saved === undefined ? buildFish(terrain, grid.seed) : new Map(saved.fish)
  const startSeconds = saved?.seconds ?? options.startSeconds ?? 0
  /** 载入的工地：暂停 / 附属格是后加的字段，旧档没有按未暂停 / 单附格归一 */
  const restoredSites: readonly BuildSite[] =
    saved === undefined
      ? []
      : saved.sites.map((site) => {
          const legacy = site as BuildSite & { readonly annex?: TileCoord }
          const { annex, ...rest } = legacy
          const annexes =
            site.annexes ?? (annex === undefined ? undefined : [annex])
          return {
            ...rest,
            paused: site.paused ?? false,
            ...(annexes === undefined ? {} : { annexes }),
          }
        })
  const restoredMarket = restoredSites.find((site) => site.building === 'market')?.coord ?? null
  /** 载入的种植园：作物是 0.2.13-1 加的字段，旧档没有它，按莓果读 */
  const restoredPlantations: readonly PlantationFarm[] = (saved?.plantations ?? []).map((farm) => ({
    ...farm,
    crop: farm.crop ?? DEFAULT_PLANTATION_CROP,
    fields: farm.fields.map((field) => ({
      ...field,
      crop: field.crop ?? DEFAULT_PLANTATION_CROP,
    })),
  }))
  const restoredFields = restoredPlantations.flatMap((farm) => farm.order)
  /** 出现点记录：0.2.7-2 的旧档只有格子，补一个落成时刻；没带、或档里的格子走不到市场，照规则给有市场的档重挑一个 */
  const restoredPost = ((): CaravanPostSpot | null => {
    const savedPost = saved?.caravanPost
    const spot: CaravanPostSpot | null =
      savedPost === undefined || savedPost === null
        ? null
        : 'coord' in savedPost
          ? savedPost
          : { coord: savedPost, placedAt: startSeconds }
    if (restoredMarket === null) return spot
    if (spot !== null && shortestWalk(spot.coord, [restoredMarket], tiles).length > 0) return spot
    const picked = caravanPostOf(grid.cells, tiles, restoredSites, restoredMarket, restoredFields)
    return picked === null ? spot : { coord: picked, placedAt: spot?.placedAt ?? startSeconds }
  })()
  /** 科技：新档直接读；0.2.10-2 的旧档只有 `tax`，读成已买 Taxation */
  const restoredTech: TechState | null =
    saved?.tech ?? (saved?.tax ? { owned: ['tax'], lastTaxAt: saved.tax.lastTaxAt } : null)
  /** 老档的出现点还没通路：补一条直通市场的（已经通了 `roadTo` 交回空，旧路段不动） */
  const restoredRoads =
    restoredPost !== null && restoredMarket !== null
      ? withLinks(
          saved?.roads ?? [],
          roadTo(restoredPost.coord, { roads: [], sites: [restoredMarket] }, tiles),
        )
      : (saved?.roads ?? [])
  const lastMealAt =
    Math.floor(startSeconds / VILLAGER_MEAL_SETTLE_GAME_SECONDS) *
    VILLAGER_MEAL_SETTLE_GAME_SECONDS
  /** 载入的仓储：趋势快照是后加的，旧档补一份平的；存量缺的资源键补 0 */
  const restoredStorage: StoreState =
    saved === undefined
      ? {
          camp: options.resources ?? DEFAULT_RESOURCES,
          warehouses: [],
          past: options.resources ?? DEFAULT_RESOURCES,
          sampledAt: startSeconds,
          trends: FLAT_TRENDS,
        }
      : {
          ...saved.storage,
          camp: { ...EMPTY_RESOURCES, ...saved.storage.camp },
          warehouses: saved.storage.warehouses.map((entry) => ({
            ...entry,
            stock: { ...EMPTY_RESOURCES, ...entry.stock },
          })),
          past: { ...EMPTY_RESOURCES, ...saved.storage.past },
          trends: { ...FLAT_TRENDS, ...saved.storage.trends },
        }
  /** 镇上仓储合计：订单进池判定用 */
  const restoredStock = restoredStorage.warehouses.reduce(
    (sum, warehouse) => addStock(sum, warehouse.stock),
    restoredStorage.camp,
  )
  /** 订单是后加的：旧档没这一项按没摇过读；行程在但没订单的（中途读档）按当时镇况补摇一次 */
  const restoredOrders: OrdersState =
    saved?.orders === undefined
      ? saved?.caravanTrip == null
        ? EMPTY_ORDERS
        : {
            orders: tradeOrdersOf(
              orderPoolOf(TRADE_SPECS, restoredSites, restoredStock, startSeconds),
              TRADE_SPECS,
              grid.seed,
              saved.caravanTrip.year,
            ),
            done: [],
          }
      : { ...EMPTY_ORDERS, ...saved.orders }
  const runtime = Runtime.make({
    resources: [
      [Grid, grid],
      [Tiles, tiles],
      [Props, props],
      [Fish, fish],
      [Time, { seconds: startSeconds, speed: DEFAULT_SPEED, lastAt: startSeconds }],
      [Sites, restoredSites],
      [CaravanPost, restoredPost],
      // 当次行程是后加的：旧档没带就让 `Game/UpdateCaravan` 按时刻重建
      [Caravan, saved?.caravanTrip ?? null],
      [Roads, restoredRoads],
      [Harvests, saved?.harvests ?? []],
      [Plantations, restoredPlantations],
      [Sawmills, saved?.sawmills ?? []],
      // 熏鱼坊是后加的：旧档没带按空表读；条目里缺的原料字段按 0 补
      [
        Smokehouses,
        (saved?.smokehouses ?? []).map((entry) => ({
          ...entry,
          rawWood: entry.rawWood ?? 0,
          rawFish: entry.rawFish ?? 0,
        })),
      ],
      [
        Storage,
        restoredStorage,
      ],
      [Carts, saved?.carts ?? []],
      // 口粮选择是后加的：旧档按默认（食物 + 鱼）读；非法值 / 空数组也回到默认
      [MealPlan, { choices: normalizeMealChoices(saved?.mealChoices) }],
      // 心情节拍不入档：读档从空队列起步
      [MoodQueue, []],
      [
        Consumption,
        (saved?.consumption === undefined
          ? { lastMealAt, last: { at: lastMealAt, ...EMPTY_MEAL_TALLY } }
          : {
              ...saved.consumption,
              last: { ...EMPTY_MEAL_TALLY, ...saved.consumption.last },
            }) satisfies ConsumptionState,
      ],
      // 心情是后加的：旧档村民没这个字段，按基准线读
      [
        Villagers,
        saved?.villagers.map((villager) => ({ ...villager, mood: villager.mood ?? MOOD_BASE })) ??
          NO_VILLAGERS,
      ],
      // 植树是后加的：旧档没有这一项，按还没开始长读
      [Plantings, saved?.plantings ?? []],
      // 科技是后加的：旧档没有它按什么都没买；0.2.10-2 的 `tax` 字段读成已买 Taxation
      [Tech, restoredTech],
      // 经验是后加的：旧档没有它，按初始态读，不往回补数；变动队列不入档
      [Experience, {
        state:
          saved?.experience === undefined
            ? initialExperience(startSeconds)
            : { ...saved.experience, age: saved.experience.age ?? 1 },
        notices: [],
      }],
      // 镇志是后加的：旧档没有它，按空镇志读；已满足的里程碑下一帧照常达成
      [Chronicle, saved?.chronicle === undefined ? EMPTY_CHRONICLE : { ...EMPTY_CHRONICLE, ...saved.chronicle }],
      // 节庆是后加的：旧档没这一项 / 只带旧字段，按没确认、没办过读
      [
        Festival,
        saved?.festival === undefined
          ? EMPTY_FESTIVAL
          : {
              confirmedFor: saved.festival.confirmedFor ?? null,
              lastFestivalAt: saved.festival.lastFestivalAt ?? null,
              lastResult: saved.festival.lastResult ?? null,
            },
      ],
      // 请愿是后加的：旧档没这一项，按没愿望、没定节点读
      [
        Petitions,
        saved?.petition === undefined ? EMPTY_PETITION : { ...EMPTY_PETITION, ...saved.petition },
      ],
      // 订单只存本次来访的：读档落在来访中途就接着交（上面已补摇）
      [Orders, restoredOrders],
      // 门外客人：读档回来人还在门口等答复，超时按到场时刻接着算
      [Arrivals, saved?.arrivals ?? null],
    ],
    services: [[HostInput, input]],
  })
  /** 资源在 `Runtime.make` 里都注册过；缺了就是接线错了 */
  const required = <T>(descriptor: Resource<T, string>): T => {
    const value = runtime.getResource(descriptor)
    if (value === undefined) throw new Error(`[game] ${descriptor.id} 资源没注册`)
    return value
  }
  let cached: WorldView | null = null
  /** 上一帧的视图输入（顺序固定）：新增世界资源只在这里加一项 */
  let cachedInputs: readonly unknown[] | null = null
  let cachedSites: readonly BuildSite[] | null = null
  let cachedVillagers: readonly Villager[] | null = null
  let cachedPlantations: readonly PlantationFarm[] | null = null
  let cachedFields: readonly FarmFieldView[] = []
  let cachedFieldSlots: readonly TileCoord[] = []
  let cachedSpotTiles: TileMap | null = null
  /** 空位按「人名单 + 建筑 + 格子表」算一次：三者不变就是同一份数组，场景层按引用判断要不要重新挑站 */
  let cachedSpots: readonly HomeSpots[] = NO_SPOTS
  let cachedStoreView: {
    readonly state: StoreState
    readonly camp: TileCoord | null
    readonly storage: ResourceStock
    readonly stores: readonly StoreView[]
  } | null = null

  /** 合计与每座仓储：仓储资源没变就交回同一份，资源栏不会每帧重绘 */
  const storeViewOf = (
    state: StoreState,
    camp: TileCoord | null,
    campBuilding: 'base-camp' | 'grand-camp' | 'great-camp',
  ): { readonly storage: ResourceStock; readonly stores: readonly StoreView[] } => {
    const sameCamp =
      cachedStoreView !== null &&
      (cachedStoreView.camp === null || camp === null
        ? cachedStoreView.camp === camp
        : sameCoord(cachedStoreView.camp, camp))
    if (cachedStoreView !== null && cachedStoreView.state === state && sameCamp) {
      return cachedStoreView
    }
    const storage = state.warehouses.reduce(
      (sum, warehouse) => addStock(sum, warehouse.stock),
      state.camp,
    )
    const stores: StoreView[] = []
    if (camp !== null) {
      stores.push({
        coord: camp,
        building: campBuilding,
        stock: state.camp,
        capacity: storageCapacityOf(campBuilding) ?? 0,
        total: storageTotal(state.camp),
      })
    }
    for (const warehouse of state.warehouses) {
      stores.push({
        coord: warehouse.coord,
        building: 'warehouse',
        stock: warehouse.stock,
        capacity: storageCapacityOf('warehouse') ?? 0,
        total: storageTotal(warehouse.stock),
      })
    }
    cachedStoreView = { state, camp, storage, stores }
    return cachedStoreView
  }

  /** 采掉元素的格：和种子底表对差，帧内局部键 */
  const clearedKeys = (): number[] => {
    const current = required(Tiles)
    const cleared: number[] = []
    for (const cell of grid.cells) {
      const base = baseTiles.get(cell)
      const now = current.get(cell)
      if (base?.element !== undefined && now?.element === undefined) {
        cleared.push(localKey(grid.frame, cell.col, cell.row))
      }
    }
    return cleared
  }

  /** 持久化快照：静态地形不存，照种子重建 */
  const saveGame = (): GameSave => ({
    version: SAVE_VERSION,
    seed: grid.seed,
    name,
    terrain: terrainKind,
    seconds: required(Time).seconds,
    props: required(Props),
    cleared: clearedKeys(),
    fish: [...required(Fish).entries()],
    sites: required(Sites),
    roads: required(Roads),
    harvests: required(Harvests),
    plantations: required(Plantations),
    sawmills: required(Sawmills),
    smokehouses: required(Smokehouses),
    storage: required(Storage),
    carts: required(Carts),
    consumption: required(Consumption),
    mealChoices: required(MealPlan).choices,
    experience: required(Experience).state,
    chronicle: required(Chronicle),
    tech: required(Tech),
    plantings: required(Plantings),
    caravanPost: required(CaravanPost),
    caravanTrip: required(Caravan),
    villagers: required(Villagers),
    festival: required(Festival),
    petition: required(Petitions),
    orders: required(Orders),
    arrivals: required(Arrivals),
  })

  return {
    input,
    tick: () => runtime.tick(gameSchedule),
    save: saveGame,
    view: () => {
      const time = required(Time)
      const grid = required(Grid)
      const tiles = required(Tiles)
      const props = required(Props)
      const fish = required(Fish)
      const sites = required(Sites)
      const roads = required(Roads)
      const villagers = required(Villagers)
      const harvests = required(Harvests)
      const plantations = required(Plantations)
      const sawmills = required(Sawmills)
      const smokehouses = required(Smokehouses)
      const store = required(Storage)
      const consumption = required(Consumption)
      const mealPlan = required(MealPlan)
      const experience = required(Experience)
      const chronicleState = required(Chronicle)
      const festivalState = required(Festival)
      const petitionState = required(Petitions)
      const ordersState = required(Orders)
      const arrivalsState = required(Arrivals)
      const tech = required(Tech)
      const treeOwned = tech?.owned.includes('tree-planting') ?? false
      const plantingState = required(Plantings)
      const carts = required(Carts)
      const post = required(CaravanPost)
      const caravanState = required(Caravan)
      const inputs = [
        time.seconds,
        time.speed,
        grid,
        tiles,
        props,
        fish,
        sites,
        roads,
        villagers,
        harvests,
        plantations,
        sawmills,
        smokehouses,
        store,
        consumption,
        mealPlan,
        experience,
        tech,
        plantingState,
        carts,
        post,
        caravanState,
        chronicleState,
        petitionState,
        ordersState,
        arrivalsState,
        input.selectVillager ?? null,
      ]
      if (
        cached !== null &&
        cachedInputs !== null &&
        inputs.every((value, index) => value === cachedInputs![index])
      )
        return cached
      if (plantations !== cachedPlantations) {
        cachedPlantations = plantations
        cachedFields = farmFieldViews(plantations)
        cachedFieldSlots = plantations.flatMap((farm) => farm.order)
      }
      const spotsStale =
        villagers !== cachedVillagers || sites !== cachedSites || tiles !== cachedSpotTiles
      cachedSites = sites
      cachedVillagers = villagers
      cachedSpotTiles = tiles
      if (spotsStale) {
        const groups: HomeSpots[] = []
        const seen = new Set<string>()
        for (const villager of villagers) {
          const key = tileKey(villager.home)
          if (seen.has(key)) continue
          seen.add(key)
          groups.push({ home: villager.home, spots: homeSpots(villager.home, tiles, sites) })
        }
        cachedSpots = groups
      }
      const clock = clockAt(time.seconds)
      const campSite = sites.find((site) => isCampBuilding(site.building))
      const finishedBuildings = sites.filter(
        (site) => stageAt(site, time.seconds) === 'finished',
      ).length
      const winterDays = winterDaysLeftAt(time.seconds)
      const viewCal = calendarAt(time.seconds)
      const winterNow = isFrozenSeason(viewCal.season)
      const omenId = omenOf(grid.seed, viewCal.year)
      const omenSeason = omenSeasonOf(omenId)
      /** 预估与实扣同档的柴火倍率：只有暖冬 / 严冬不为 1 */
      const omenFuelRate = fuelRateOf(omenId)
      const derivedStore = storeViewOf(
        store,
        campSite?.coord ?? null,
        campSite !== undefined && isCampBuilding(campSite.building) ? campSite.building : 'base-camp',
      )
      const visit = caravanState === null ? null : caravanVisitAt(time.seconds, caravanState)
      const marketSite = sites.find((site) => site.building === 'market')
      const tradeOffer = tradeOfferOf(
        TRADE_SPECS,
        grid.seed,
        caravanState?.year ?? calendarAt(time.seconds).year,
        marketRateAt(time.seconds, grid.seed),
      )
      const tradeLots = tradableLotsOf(tradeOffer, derivedStore.storage)
      const buyOffer = buyOfferOf(TRADE_SPECS)
      const freeSpace = derivedStore.stores.reduce(
        (sum, store) => sum + Math.max(0, store.capacity - store.total),
        0,
      )
      const facts = milestoneFactsOf({
        seconds: time.seconds,
        sites,
        storage: derivedStore.storage,
        people: villagers.length,
        mealChoices: mealPlan.choices,
        deliveries: chronicleState.deliveries,
        trades: chronicleState.trades,
        festivals: chronicleState.festivals,
        incidentAt: chronicleState.incidentAt,
      })
      const doneMilestones = new Set(chronicleState.milestones.map((entry) => entry.id))
      const nextMilestone = nextMilestoneOf(doneMilestones, experience.state.age)
      const goal: GoalView =
        chronicleState.foundedAt !== null
          ? { kind: 'founded' }
          : !sites.some((site) => isCampBuilding(site.building))
            ? { kind: 'camp' }
            : nextMilestone === null
              ? {
                  kind: 'age',
                  progress: {
                    current: experience.state.value,
                    target: experienceCapOf(experience.state.age, age2Unlocks(sites, tech)),
                  },
                }
              : {
                  kind: 'milestone',
                  id: nextMilestone.id,
                  xp: nextMilestone.xp,
                  progress: milestoneProgressOf(nextMilestone, facts),
                }
      const chronicleView: ChronicleView = {
        entries: MILESTONE_SPECS.map((spec) => ({
          id: spec.id,
          age: spec.age,
          xp: spec.xp,
          at: chronicleState.milestones.find((entry) => entry.id === spec.id)?.at ?? null,
        })),
        events: chronicleState.events,
      }
      const founded: FoundedView | null =
        chronicleState.foundedAt === null
          ? null
          : {
              at: chronicleState.foundedAt,
              days: Math.floor(chronicleState.foundedAt / DAY_GAME_SECONDS) + 1,
              population: villagers.length,
              buildings: buildingCountsOf(sites),
              tradeValue: chronicleState.tradeValue,
              festivals: chronicleState.festivals,
              departures: chronicleState.departures,
            }
      const festivalAtNext = nextFestivalAt(time.seconds, grid.seed)
      const festivalConfirmed = festivalState.confirmedFor === festivalAtNext
      const festivalResult =
        festivalState.lastFestivalAt === festivalAtNext ? festivalState.lastResult : null
      // 在席 = 开席那拍起到散场（D4 18:00~00:00），别季的第 4 天不算
      const festivalHolding =
        festivalConfirmed &&
        time.seconds >= festivalAtNext &&
        time.seconds < festivalAtNext + (FESTIVAL_END_HOUR - FESTIVAL_HOUR) * 3600
      cached = {
        seconds: time.seconds,
        speed: time.speed,
        clock,
        grid,
        tiles,
        props,
        fish,
        caravanPost: post?.coord ?? null,
        caravan:
          visit === null || caravanState === null
            ? null
            : { ...visit, target: caravanState.target, route: caravanState.route },
        trade: {
          reason:
            marketSite === undefined
              ? 'no-market'
              : visit === null || (visit.stage !== 'resting' && visit.stage !== 'camped')
                ? 'no-caravan'
                : null,
          offer: tradeOffer.map((item, index) => ({ ...item, max: tradeLots[index]! })),
          orders: ordersState.orders.map((order, index) => ({
            items: order.items,
            coins: order.coins,
            done: ordersState.done.includes(index),
          })),
          buy: buyOffer,
          freeSpace,
          tech: { owned: tech?.owned ?? [] },
        },
        plantings: plantingState.flatMap((state) =>
          state.groves.map((grove) => ({
            coord: grove.coord,
            progress: Math.min(grove.grown / plantingMatureSeconds(grove.cover), 1),
          })),
        ),
        sites: sites.map((site) => {
          const stage = stageAt(site, time.seconds)
          const harvest = harvests.find((state) => sameCoord(state.camp, site.coord))
          const farm = plantations.find((state) => sameCoord(state.coord, site.coord))
          const mill = sawmills.find((state) => sameCoord(state.coord, site.coord))
          const shop = smokehouses.find((state) => sameCoord(state.coord, site.coord))
          const trip = carts.find((state) => sameCoord(state.camp, site.coord))
          const progress = trip === undefined ? null : cartProgressAt(trip, time.seconds)
          const field = farm?.harvest === null || farm?.harvest === undefined
            ? null
            : farm.fields[farm.harvest.field] ?? null
          return {
            ...site,
            stage,
            progress: progressAt(site, time.seconds),
            working:
              site.startedAt !== null && time.seconds >= site.startedAt && stage !== 'finished',
            workNow: isWorkHour(clock.hours, workHoursOf(site.building)),
            ...(harvest === undefined ? {} : { harvest: harvestViewOf(harvest, site.building) }),
            ...(site.building === 'lumber-camp' && treeOwned
              ? {
                  lumberUpgrade: lumberUpgradeBlock(
                    site,
                    tiles,
                    sites,
                    cachedFieldSlots,
                    post?.coord ?? null,
                    time.seconds,
                  ),
                }
              : {}),
            ...(mill === undefined
              ? {}
              : {
                  process: {
                    product: 'plank' as const,
                    raws: [
                      {
                        kind: 'wood' as const,
                        stored: mill.raw,
                        capacity: SAWMILL_RAW_CAPACITY,
                      },
                    ],
                    stored: Math.floor(mill.stored),
                    capacity: GATHER_CAPACITY,
                    full: mill.stored >= GATHER_CAPACITY,
                  },
                }),
            ...(shop === undefined
              ? {}
              : {
                  process: {
                    product: 'smoked-fish' as const,
                    raws: [
                      {
                        kind: 'wood' as const,
                        stored: shop.rawWood,
                        capacity: SMOKEHOUSE_RAW_CAPACITY,
                      },
                      {
                        kind: 'fish' as const,
                        stored: shop.rawFish,
                        capacity: SMOKEHOUSE_RAW_CAPACITY,
                      },
                    ],
                    stored: Math.floor(shop.stored),
                    capacity: GATHER_CAPACITY,
                    full: shop.stored >= GATHER_CAPACITY,
                  },
                }),
            ...(farm === undefined
              ? {}
              : {
                  farm: {
                    crop: farm.crop,
                    cropChoices: cropChoicesOf(tech?.owned ?? []),
                    target: field?.coord ?? null,
                    harvesting: farm.harvest !== null,
                    stored: farm.stored,
                    capacity: GATHER_CAPACITY,
                    full: farm.stored >= GATHER_CAPACITY,
                  },
                }),
            ...(trip === undefined || progress === null
              ? {}
              : { cart: { load: trip.load, dest: trip.dest, ...progress } }),
          }
        }),
        fields: cachedFields,
        fieldSlots: cachedFieldSlots,
        roads,
        villagers,
        villageSpots: cachedSpots,
        homes: homesOf(sites, villagers),
        guests: guestViewOf(arrivalsState, sites, time.seconds),
        population: {
          people: villagers.length,
          working: villagers.filter((villager) => villager.workplace !== null).length,
          jobs: sites.reduce((total, site) => total + jobSlotsOf(site.building), 0),
        },
        villagersOut: villagersOutAt(clock.hours) || festivalHolding,
        festival: {
          id: festivalOf(calendarAt(festivalAtNext).year, grid.seed),
          at: festivalAtNext,
          confirmed: festivalConfirmed,
          open:
            experience.state.age >= 2 &&
            time.seconds < festivalDeadlineAt(calendarAt(festivalAtNext).year, grid.seed),
          result: festivalResult,
          holding: festivalHolding,
        },
        omen: {
          id: omenId,
          season: omenSeason,
          active: omenSeason === viewCal.season,
        },
        petition: (() => {
          const wish = petitionState.current ?? petitionState.last?.petition ?? null
          if (wish === null) return null
          return {
            kind: wish.kind,
            ...(wish.building === undefined ? {} : { building: wish.building }),
            villagerId: wish.villagerId,
            name: villagers.find((each) => each.id === wish.villagerId)?.name ?? '',
            raisedAt: wish.raisedAt,
            dueAt: wish.dueAt,
            left: Math.max(wish.dueAt - time.seconds, 0),
            result: petitionState.current === null ? (petitionState.last?.result ?? null) : null,
          }
        })(),
        meal: consumption.last,
        mealChoices: mealPlan.choices,
        town: {
          daily: dailyConsumptionOf(villagers.length, finishedBuildings, winterNow, omenFuelRate),
          winterDays,
          winter: winterConsumptionOf(
            villagers.length,
            finishedBuildings,
            winterDays,
            omenFuelRate,
          ),
        },
        experience: experienceViewOf(
          experience.state,
          age2Unlocks(sites, tech),
          experience.notices,
        ),
        goal,
        chronicle: chronicleView,
        founded,
        selectedVillager: selectedVillagerOf(
          villagers,
          sites,
          input.selectVillager ?? null,
          petitionState.current,
        ),
        campUpgrade: campUpgradeBlock(
          tiles,
          sites,
          cachedFieldSlots,
          derivedStore.storage,
          experience.state.value,
          time.seconds,
          post?.coord ?? null,
        ),
        greatCampUpgrade: greatCampUpgradeBlock(
          tiles,
          sites,
          cachedFieldSlots,
          derivedStore.storage,
          experience.state.value,
          time.seconds,
          post?.coord ?? null,
        ),
        storage: derivedStore.storage,
        resourceTrends: store.trends,
        stores: derivedStore.stores,
      }
      cachedInputs = inputs
      return cached
    },
  }
}
