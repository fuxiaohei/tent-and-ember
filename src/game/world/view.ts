/**
 * 世界快照的读模型：页面与场景只认这里的类型，不碰世界内部状态。
 *
 * 纯数据 + 纯映射函数（状态 → 读数），不依赖 three / DOM / Solid。
 */
import {
  GUEST_WAIT_GAME_SECONDS,
  HOME_LUXURY_AGE,
  type MilestoneId,
  type PopulationCount,
  type TechId,
  type TraitId,
} from '@src/game/core/balance'
import {
  buildingSerialOf,
  housingOf,
  isCampBuilding,
  type BuildSite,
  type PlaceableBuilding,
  type SiteStage,
  type UpgradeBlock,
} from '@src/game/core/construction'
import type { CaravanStage } from '@src/game/core/caravan'
import {
  type DailyConsumption,
  type MealKind,
  type MealTally,
} from '@src/game/core/consumption'
import type { ExperienceView } from '@src/game/core/experience'
import type { SnowCoverStamp } from '@src/game/core/snowCover'
import type { FarmFieldView } from '@src/game/core/farm'
import type { FestivalCost } from '@src/game/core/festival'
import type { FishStock } from '@src/game/core/hex/fish'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import {
} from '@src/game/core/hex/harvest'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { MapProps } from '@src/game/core/hex/props'
import type { ExpansionDirection } from '@src/game/core/hex/parcels'
import type { TechCard } from '@src/game/core/balance'
import type { RoadLink } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { BuildingId, CropId } from '@src/game/core/hex/specimens'
import type { GameClock, GameSpeed, FestivalId } from '@src/game/core/gameTime'
import type { MilestoneProgress } from '@src/game/core/milestones'
import type { Omen } from '@src/game/core/omen'
import type { Petition, PetitionWish } from '@src/game/core/petition'
import type { ResourceKind, ResourceStock, TrendStates } from '@src/game/core/resources'
import type { SeasonKind } from '@src/game/core/season'
import { homeDoor, traitOf, type HomeSpots, type Villager } from '@src/game/core/villagers'
import type { ArrivalsState, ChronicleEvent } from '@src/game/world/schema'
import {
  homeSupplyAt,
  luxurySummaryOf,
  supplySummaryOf,
  type HomeCartProgress,
  type HomeSupply,
  type SupplySummary,
  type LuxurySummary,
} from '@src/game/core/supplies'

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

/** 一座能收货的仓储：营地、仓库或迁移者营地 */
export interface StoreView {
  readonly coord: TileCoord
  readonly building: PlaceableBuilding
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

/** 科技：已买下的 id 按买下顺序；本期商队摆的卡（买走的不在这列） */
export interface TechView {
  readonly owned: readonly TechId[]
  /** 本期商队摆出来的卡：按当年池子抽，买走的空着，来年重抽 */
  readonly offers: readonly TechCard[]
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
  /** 采石场升级成石料场卡在哪一项：`null` = 可以升级；没解锁科技时不带这一项 */
  readonly quarryUpgrade?: UpgradeBlock
  /** 住宅升级成石造住宅卡在哪一项：`null` = 可以升级；没解锁科技时不带这一项 */
  readonly residenceUpgrade?: UpgradeBlock
  /** 建成的伐木场带采集读值；别的建筑没有 */
  readonly harvest?: HarvestView
  /** 建成的种植园带田与库存读值 */
  readonly farm?: FarmView
  /** 建成的锯木厂 / 熏鱼坊带加工读值 */
  readonly process?: ProcessView
  /** 有车在路上的伐木场带这一项；场景按它摆推车的人 */
  readonly cart?: CartView
  /** 仓库送货小车当前路段：场景按它摆仓库小人与车 */
  readonly supplyCart?: HomeCartProgress
}

/** 人口消耗读值：最近一餐的时点与结果 */
export interface MealView extends MealTally {
  readonly at: number
}

/** 世界快照：HUD / 场景只读这一份 */
/** 小镇消耗预估：每天多少、过冬还要多少 */
export interface TownView {
  /** 当前季节一整天的消耗：口粮按份、木含维护与冬季柴火、石是 AGE2 起的维护 */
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
export function guestViewOf(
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
export function buildingCountsOf(
  sites: readonly BuildSite[],
): readonly { readonly building: BuildingId; readonly count: number }[] {
  const counts = new Map<BuildingId, number>()
  for (const site of sites) counts.set(site.building, (counts.get(site.building) ?? 0) + 1)
  return [...counts].map(([building, count]) => ({ building, count }))
}

/** 住处占位：每座住处住几人 / 空几位；按 `(col, row)` 升序，现算不入档 */
export function homesOf(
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
  /** 住址工具架读数与住民加成；住址没有工具架时不带 */
  readonly supply?: SupplySummary
  /** 享受料 / 心情读数；AGE IV 起才带 */
  readonly luxury?: LuxurySummary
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
  supplies: readonly HomeSupply[] = [],
  /** 当前纪元：工具加成 AGE III 起展示 */
  age = 1,
  /** 是否冬天：享受料心情增量用 */
  winter = false,
): SelectedVillagerView | null {
  if (id === null) return null
  const villager = villagers.find((each) => each.id === id)
  if (villager === undefined) return null
  const home = sites.find((site) => sameCoord(site.coord, villager.home))
  if (home === undefined) return null
  /** 愿望是他提的才带上 */
  const wish = petition !== null && petition.villagerId === villager.id ? petition : null
  const supply = homeSupplyAt(supplies, villager.home)
  // 工具加成 AGE III 起展示：AGE I / II 连工具素材都没有，不上名片
  const supplyView =
    supply === undefined || age < 3
      ? {}
      : {
          supply: supplySummaryOf(supply),
          ...(age >= HOME_LUXURY_AGE ? { luxury: luxurySummaryOf(supply, winter) } : {}),
        }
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
      ...supplyView,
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
    ...supplyView,
  }
}

/** 节庆读数：今年的节、确认状态、这一场的结果与在席状态 */
export interface FestivalView {
  readonly id: FestivalId
  readonly at: number
  /** 现价的三样花费：人头与金币费率按现在算，确认扣的是确认那刻的价 */
  readonly cost: FestivalCost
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

/** 建城收尾读数：完成时刻与当前是否满足条件 */
export interface CityGoalView {
  readonly completedAt: number | null
  readonly met: boolean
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
  /** 积雪上下文：渲染按它逐件挑盖雪的件 */
  readonly snow: SnowCoverStamp
  /** 第二块地的方向：seed 摇定，读档不重摇 */
  readonly expansion: ExpansionDirection
  /** 已解锁的地块号（0 = 主岛） */
  readonly parcels: readonly number[]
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
  /** 石板路科技已买下：自动路网按石板路渲染与计时 */
  readonly stoneRoads: boolean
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
  /** 建城收尾：完成时刻与当前是否全满足 */
  readonly cityGoal: CityGoalView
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
  /** 各居住建筑的工具架状态 */
  readonly supplies: readonly HomeSupply[]
}

