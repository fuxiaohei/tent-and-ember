/**
 * 世界 schema：只登记描述符，不含逻辑。
 *
 * 命名统一 `Game/` 前缀 —— ECS 库按 id 全局唯一，前缀就是命名空间。
 */
import { Resource, Service } from '@src/ecs'
import type { MilestoneId, TechId } from '@src/game/core/balance'
import type { TreeCover } from '@src/game/core/hex/trees'
import type { BuildSite, PlaceableBuilding, PlaceRequest } from '@src/game/core/construction'
import type { CaravanTrip } from '@src/game/core/caravan'
import type { TradeOrder, TradeRequest } from '@src/game/core/trade'
import type { MealKind, MealTally } from '@src/game/core/consumption'
import type { ExperienceRuntime } from '@src/game/core/experience'
import type { GameSpeed } from '@src/game/core/gameTime'
import type { Weather } from '@src/game/core/weather'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { CropId } from '@src/game/core/hex/specimens'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { MapProps } from '@src/game/core/hex/props'
import type { PlantationFarm } from '@src/game/core/farm'
import type { SiteHarvest } from '@src/game/core/hex/harvest'
import type { CartTrip } from '@src/game/core/hex/delivery'
import type { FishStock } from '@src/game/core/hex/fish'
import type { RoadLink } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { ResourceStock, TrendStates } from '@src/game/core/resources'
import type { ExpansionDirection } from '@src/game/core/hex/parcels'
import type { Villager } from '@src/game/core/villagers'
import type { Petition } from '@src/game/core/petition'
import type { SupplyState } from '@src/game/core/supplies'

/** 地图形状：开局生成一次，场景与后续系统读同一份 */
export const Grid = Resource<MapShape>()('Game/Grid')

/** 坐标 → 格子信息：地形与以后加的建筑 / 资源都从这里查；世界用 `scopedTiles` 的壳，锁着的地块按帧外空地答 */
export const Tiles = Resource<TileMap>()('Game/Tiles')

/** 树与石头的位置：场景按它铺几何 */
export const Props = Resource<MapProps>()('Game/Props')

/** 每格鱼的储量：消耗写低、恢复写高（cap 不动） */
export const Fish = Resource<ReadonlyMap<string, FishStock>>()('Game/Fish')

/** 拓土状态：方向与已解锁块号；四块地的静态数据开局全量算好，解锁只翻开关 */
export interface ExpansionState {
  readonly direction: ExpansionDirection
  /** 已解锁的块号（0 = 主岛） */
  readonly parcels: readonly number[]
}

export const Expansion = Resource<ExpansionState>()('Game/Expansion')

/** 已经落下的建筑：每落一座 append 一条 */
export const Sites = Resource<readonly BuildSite[]>()('Game/Sites')

/** 商队出现点：市场落下时挑定的旗标格 + 落下的时刻（判补场）；没市场（或没挑到）是 `null` */
export interface CaravanPostSpot {
  readonly coord: TileCoord
  readonly placedAt: number
}

export const CaravanPost = Resource<CaravanPostSpot | null>()('Game/CaravanPost')

/** 当次来访的行程：出场时刻 / 落脚格 / 路线定死；空窗是 `null` */
export const Caravan = Resource<CaravanTrip | null>()('Game/Caravan')

/** 建筑之间踩出来的土路：按段记，只增不改 */
export const Roads = Resource<readonly RoadLink[]>()('Game/Roads')

/** 每座建成的生产建筑一条采集状态（伐木场 / 采石场） */
export const Harvests = Resource<readonly SiteHarvest[]>()('Game/Harvests')

/** 每座建成的种植园一条状态：六格轮种、采摘与场地库存 */
export const Plantations = Resource<readonly PlantationFarm[]>()('Game/Plantations')

/**
 * 锯木厂一条生产记录：原料仓（木头）与产品仓（木板）分开记账，都不进资源栏。
 * `progress` 是下一块板攒到哪（0..1），停产时不动；`sendAt` / `lastAt` 语义同 `SiteHarvest`。
 */
export interface SawmillWork {
  readonly coord: TileCoord
  readonly raw: number
  readonly stored: number
  readonly progress: number
  readonly sendAt?: number
  readonly lastAt: number
}

/** 每座建成的锯木厂一条加工状态 */
export const Sawmills = Resource<readonly SawmillWork[]>()('Game/Sawmills')

/**
 * 熏鱼坊一条生产记录：原料仓（木头 / 鱼）与产品仓（熏鱼）分开记账，都不进资源栏。
 * `progress` 是下一条熏鱼攒到哪（0..1），停产时不动；`sendAt` / `lastAt` 语义同 `SiteHarvest`。
 */
export interface SmokehouseWork {
  readonly coord: TileCoord
  readonly rawWood: number
  readonly rawFish: number
  readonly stored: number
  readonly progress: number
  readonly sendAt?: number
  readonly lastAt: number
}

/** 每座建成的熏鱼坊一条生产状态 */
export const Smokehouses = Resource<readonly SmokehouseWork[]>()('Game/Smokehouses')

/**
 * 砖窑一条生产记录：原料仓（木头 / 黏土）与产品仓（砖）分开记账，都不进资源栏。
 * `progress` 是下一块砖攒到哪（0..1），停产时不动；`sendAt` / `lastAt` 语义同 `SiteHarvest`。
 */
export interface BrickKilnWork {
  readonly coord: TileCoord
  readonly rawWood: number
  readonly rawClay: number
  readonly stored: number
  readonly progress: number
  readonly sendAt?: number
  readonly lastAt: number
}

/** 每座建成的砖窑一条生产状态 */
export const BrickKilns = Resource<readonly BrickKilnWork[]>()('Game/BrickKilns')

/** 牧场一条产毛记录：无原料 / 无产品缓冲，产出直接进仓储；`progress` 是下一团毛攒到哪 */
export interface RanchWork {
  readonly coord: TileCoord
  readonly progress: number
  readonly lastAt: number
}

export const Ranches = Resource<readonly RanchWork[]>()('Game/Ranches')

/** 织坊一条加工记录：4 羊毛 → 1 布，转换时直接扣全局仓储；`progress` 是下一块布攒到哪 */
export interface LoomWork {
  readonly coord: TileCoord
  readonly progress: number
  readonly lastAt: number
}

export const Looms = Resource<readonly LoomWork[]>()('Game/Looms')

/**
 * 工坊一条生产记录：原料仓（木头 / 金属）与产品仓（工具）分开记账，都不进资源栏。
 * `progress` 是下一件工具攒到哪（0..1），停产时不动；`sendAt` / `lastAt` 语义同 `SiteHarvest`。
 */
export interface WorkshopWork {
  readonly coord: TileCoord
  readonly rawWood: number
  readonly rawMetal: number
  readonly stored: number
  readonly progress: number
  readonly sendAt?: number
  readonly lastAt: number
}

/** 每座建成的工坊一条生产状态 */
export const Workshops = Resource<readonly WorkshopWork[]>()('Game/Workshops')

/** 一座仓库的存量 */
export interface WarehouseStore {
  readonly coord: TileCoord
  /** 哪一座建筑在收货：仓库 / 迁移者营地，容量按它查；旧档没写按仓库读 */
  readonly building: PlaceableBuilding
  readonly stock: ResourceStock
}

/** 镇上仓储：营地一份 + 每座仓库一份 */
export interface StoreState {
  /** 基础营地那一份：开局就有 */
  readonly camp: ResourceStock
  /** 每座仓库一条，落下即登记 */
  readonly warehouses: readonly WarehouseStore[]
  /** 每种资源的趋势方向：按生产消费净速率判向（评估时刻量化到整半点） */
  readonly trends: TrendStates
}

export const Storage = Resource<StoreState>()('Game/Storage')

/** 在途的运货推车：每座生产建筑同时最多一趟 */
export const Carts = Resource<readonly CartTrip[]>()('Game/Carts')

/** 住址工具架与仓库送货小车 */
export const Supplies = Resource<SupplyState>()('Game/Supplies')

/** 人口消耗：上一次结算的整点与那一餐的结果 */
export interface ConsumptionState {
  /** 上一次已经结算过的整点（游戏秒） */
  readonly lastMealAt: number
  /** 最近一餐的结果，给界面提示 */
  readonly last: MealTally & { readonly at: number }
}

export const Consumption = Resource<ConsumptionState>()('Game/Consumption')

/** 积雪覆盖：盖雪件数占总数的比例与上一次雪量结算的整点 */
export interface SnowCoverState {
  /** 盖雪件数占总数的比例（0~`SNOW_MAX`） */
  readonly level: number
  /** 上一次雪量结算的整点（游戏秒） */
  readonly hourAt: number
}

export const SnowCover = Resource<SnowCoverState>()('Game/SnowCover')

/** 小镇口粮选择：只吃勾选的种类，至少一种（读档时由 `normalizeMealChoices` 兜底） */
export interface MealPlanState {
  readonly choices: readonly MealKind[]
}

export const MealPlan = Resource<MealPlanState>()('Game/MealPlan')

/** 节庆：确认过的那一场、最近一场的时刻与结果；入档 */
export interface FestivalState {
  /** 确认过的那场的开席游戏秒；和当年那场对不上就当没确认（跨年自动作废） */
  readonly confirmedFor: number | null
  readonly lastFestivalAt: number | null
  readonly lastResult: 'grand' | 'missed' | null
}

export const Festival = Resource<FestivalState>()('Game/Festival')

/** 请愿：当前这条愿望、下一条的提出时刻、最近了结的一条；入档 */
export interface PetitionState {
  /** 还在等结果的这条；`null` = 没有愿望 */
  readonly current: Petition | null
  /** 下一条到点提出的游戏秒；`null` = 还没定节点（营地没建成） */
  readonly nextAt: number | null
  /** 最近了结的那条与结果；`null` = 还没有了结过 */
  readonly last: { readonly petition: Petition; readonly result: 'done' | 'fall' } | null
}

export const Petitions = Resource<PetitionState>()('Game/Petition')

/** 本次来访的订单：到场摇好的组合单 + 已交割的序号；行程结束即清，入档只为读档不丢交割 */
export interface OrdersState {
  readonly orders: readonly TradeOrder[]
  /** 已交割的订单序号 */
  readonly done: readonly number[]
}

export const Orders = Resource<OrdersState>()('Game/Orders')

/** 一拍里一个村民的缺额：对到村民 id */
export interface MoodMiss {
  readonly id: number
  readonly unfed: number
  readonly cold: number
}

/** 一拍的心情节拍记录：哪一拍、谁缺多少；不入档，结算完就清 */
export interface MoodBeat {
  readonly at: number
  readonly misses: readonly MoodMiss[]
}

export const MoodQueue = Resource<readonly MoodBeat[]>()('Game/MoodQueue')

/** 一格正在长的幼林 */
export interface GroveWork {
  readonly coord: TileCoord
  /** 长成是密林还是疏林：决定成熟要几个生长期日 */
  readonly cover: TreeCover
  /** 已经长了多少生长期秒 */
  readonly grown: number
}

/** 一座 timber camp 的补种：同时在长的几格 + 下一格的计时 */
export interface PlantingWork {
  readonly camp: TileCoord
  readonly groves: readonly GroveWork[]
  /** 距下一格攒了多少生长期秒；到 `PLANTING_INTERVAL_SECONDS` 就种 */
  readonly elapsed: number
  readonly lastAt: number
}

export const Plantings = Resource<readonly PlantingWork[]>()('Game/Plantings')

/** 商队本期摆出来的科技卡：按当年池子抽 3，买走的空着，换行程 / 升代重抽 */
export interface TechOffer {
  /** 抽卡当时的行程出场时刻：来年换行程就重抽 */
  readonly at: number
  /** 抽卡当时的纪元：升代重抽 */
  readonly age: number
  readonly ids: readonly TechId[]
}

/** 科技状态：买下了哪些、Taxation 上一次结算在哪个正午、本期商队摆的卡 */
export interface TechState {
  /** 已买下的科技，按买下顺序 */
  readonly owned: readonly TechId[]
  /** Taxation 上一次结算的正午；没买过时保持 0 */
  readonly lastTaxAt: number
  /** 本期商队摆的卡；旧档没有按「还没摆出来」读 */
  readonly offer?: TechOffer
}

export const Tech = Resource<TechState | null>()('Game/Tech')

/** 经验：涨跌状态 + 变动队列；小时结算（凌晨 4 点的日奖励、断粮 / 欠费的扣）与落营地 / 市场、买科技的赠送都写它。队列瞬时不入档 */
export const Experience = Resource<ExperienceRuntime>()('Game/Experience')

/** 镇志里的一条：哪张里程碑、什么时候达成 */
export interface MilestoneEntry {
  readonly id: MilestoneId
  readonly at: number
}

/** 镇志：已达成的里程碑与几件会数的事 */
/** 大事记一条：离乡 / 迁入（节庆 / 请愿 / 订单后片往里加类型） */
export type ChronicleEvent =
  | { readonly type: 'departure'; readonly at: number; readonly name: string }
  | { readonly type: 'arrival'; readonly at: number; readonly name: string }

export interface ChronicleState {
  /** 按达成先后 */
  readonly milestones: readonly MilestoneEntry[]
  /** 送进仓储的车数 */
  readonly deliveries: number
  /** 成交的卖单数 */
  readonly trades: number
  /** 成交累计的金币：卖出收入与买入支出都算 */
  readonly tradeValue: number
  /** 最近一次断粮 / 维护欠费结算的游戏秒；没出过事是 null */
  readonly incidentAt: number | null
  /** 办成的节庆场次 */
  readonly festivals: number
  /** 实现了的愿望条数 */
  readonly petitions: number
  /** 交齐的订单数 */
  readonly orders: number
  /** 建镇的游戏秒；还没建镇是 null */
  readonly foundedAt: number | null
  /** 建城收尾达成的游戏秒；还没达成是 null */
  readonly cityCompletedAt?: number | null
  /** 大事记：离乡 / 迁入，时间正序 */
  readonly events: readonly ChronicleEvent[]
  /** 离乡的人数 */
  readonly departures: number
}

export const Chronicle = Resource<ChronicleState>()('Game/Chronicle')

/** 居民：营地建成的那一刻 append 一批，之后只改工作地 */
export const Villagers = Resource<readonly Villager[]>()('Game/Villagers')

/** 门外客人一个：名字与外貌种子（id / 住址在收下那刻才定） */
export interface ArrivalPerson {
  readonly name: string
  readonly seed: number
}

/** 这一波在等答复的客人：入口点 → 中心一路走进来，等 `GUEST_WAIT_GAME_SECONDS` */
export interface ArrivalsState {
  /** 从入口点出发的时刻（波次 08:00 那拍） */
  readonly departAt: number
  /** 走到中心的时刻 */
  readonly arriveAt: number
  /** 入口点 → 中心的路线（含两端） */
  readonly route: readonly TileCoord[]
  readonly people: readonly ArrivalPerson[]
}

/** 门口有没有人在等；`null` = 没有（不入档的空档按 `null` 读） */
export const Arrivals = Resource<ArrivalsState | null>()('Game/Arrivals')

/** 世界唯一的时间轴：游戏总秒数 + 倍率；`lastAt` 是上一拍的秒数（判「这一拍跨过了什么」用） */
export interface WorldTime {
  readonly seconds: number
  readonly speed: GameSpeed
  readonly lastAt: number
}

export const Time = Resource<WorldTime>()('Game/Time')

/** 暂停 / 恢复一座生产建筑 */
export interface SitePauseRequest {
  readonly coord: TileCoord
  readonly paused: boolean
}

/** 宿主输入：页面每帧往字段里填，系统消费后清空 */
export interface HostInputState {
  /** 这一帧现实过了多少秒 */
  realSeconds: number
  /** 这一帧要切换的倍率；消费后清空 */
  speed?: GameSpeed
  /** 这一帧要落的建筑；消费后清空 */
  place?: PlaceRequest
  /** 这一帧要暂停 / 恢复的生产建筑；消费后清空 */
  sitePause?: SitePauseRequest
  /** 这一帧要把营地升级成 grand camp；消费后清空 */
  upgradeCamp?: boolean
  /** 这一帧要把大营升级成 3 格大帐（建镇）；消费后清空 */
  upgradeGreatCamp?: boolean
  /** 这一帧要成交的整单；消费后清空 */
  trade?: TradeRequest
  /** 这一帧要买入的整单；消费后清空 */
  buy?: TradeRequest
  /** 这一帧要交割的订单序号；消费后清空 */
  deliverOrder?: number
  /** 这一帧要买的科技；消费后清空 */
  buyTech?: TechId
  /** 这一帧要确认的节庆；消费后清空 */
  confirmFestival?: boolean
  /** 这一帧要换的小镇口粮选择；消费后清空 */
  mealChoices?: readonly MealKind[]
  /** 这一帧要升级成 timber camp 的那座伐木场；消费后清空 */
  upgradeLumberCamp?: TileCoord
  /** 这一帧要升级成石料场的那座采石场；消费后清空 */
  upgradeQuarry?: TileCoord
  /** 这一帧要升级成石造住宅的那座住宅；消费后清空 */
  upgradeResidence?: TileCoord
  /** 这一帧要把哪座种植园改成种什么；消费后清空 */
  plantationCrop?: { readonly coord: TileCoord; readonly crop: CropId }
  /** 这一帧对门外客人的答复；消费后清空 */
  guests?: 'accept' | 'reject'
  /** 选中的村民；不消费，一直有效直到换一个（`null` = 没选中） */
  selectVillager?: number | null
  /** 调试栏钉住的天气：钉住期间雪量直接按它到位；`null` / 未设 = 跟程序化过程走 */
  weatherPin?: Weather | null
}

export const HostInput = Service<HostInputState>()('Game/HostInput')
