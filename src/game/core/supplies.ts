/**
 * 住址工具架与仓库送货小车：纯数据 + 纯函数，不碰 three / DOM。
 *
 * 住址架上三类资源（木板 / 石砖 / 工具）共 3 件容量；每类在架给住民 +5% 效率，
 * 同种多件不重复。每天 03:00 随机损耗 2 件；仓库 9:00~18:00 整点按自身库存补货到户
 * 并派小车逐户停留 30 分钟再回仓（货在派出时已扣已到，动画只是占位）。
 */
import {
  CLOTH_MOOD_BONUS,
  DAY_GAME_SECONDS,
  HOME_SUPPLY_BONUS,
  HOME_SUPPLY_CAPACITY,
  HOME_SUPPLY_DECAY_HOUR,
  HOME_SUPPLY_DECAY_PER_DAY,
  HOME_SUPPLY_KINDS,
  WAREHOUSE_DELIVERY_RADIUS,
  WAREHOUSE_DELIVERY_STOP_GAME_SECONDS,
  WINTER_COAT_MISS_PENALTY,
} from '@src/game/core/balance'
import { cartTravelSeconds } from '@src/game/core/hex/delivery'
import { hexDistance, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { mixSeed, mulberry32 } from '@src/game/core/random'

export type HomeSupplyKind = (typeof HOME_SUPPLY_KINDS)[number]

/** 小车同趟混送的货：工具三种 + 享受料（cloth）；效率口径仍只走 HOME_SUPPLY_KINDS */
export const HOME_DELIVER_KINDS = [...HOME_SUPPLY_KINDS, 'cloth'] as const
export type HomeDeliverKind = (typeof HOME_DELIVER_KINDS)[number]

/** 享受料列表（只动心情）：现在只有 cloth，以后加种往这里 plug */
export const HOME_LUXURY_KINDS = ['cloth'] as const
export type HomeLuxuryKind = (typeof HOME_LUXURY_KINDS)[number]

/** 损耗随机序的盐 */
const HOME_SUPPLY_DECAY_SALT = 4219

/** 一座住址的工具架：三类资源各几件，总量不超过 `HOME_SUPPLY_CAPACITY` */
export interface HomeSupply {
  readonly coord: TileCoord
  readonly plank: number
  readonly brick: number
  readonly tools: number
  /** 享受料：布（毛衣料），每架上限 3；只动心情不动效率 */
  readonly cloth: number
}

/** 住址架对外读数：三件数 + 住民效率倍率（1.00 / 1.05 / 1.10 / 1.15） */
export interface SupplySummary {
  readonly plank: number
  readonly brick: number
  readonly tools: number
  readonly bonus: number
}

/** 小车停靠的一站：到站与离站时刻（游戏秒） */
export interface HomeCartStop {
  readonly coord: TileCoord
  readonly arriveAt: number
  readonly leaveAt: number
}

/** 从一座仓库出发的送货小车：按站序走，最后回仓；货在建趟时已结算 */
export interface HomeCartTrip {
  readonly warehouse: TileCoord
  readonly stops: readonly HomeCartStop[]
  readonly departAt: number
  readonly backAt: number
}

/** 小车当前走到哪一段：给场景插值摆位 */
export interface HomeCartProgress {
  readonly from: TileCoord
  readonly to: TileCoord
  /** 当前路段进度 0~1；停靠时恒 1 */
  readonly phase: number
  /** 停在住址门口（30 分钟占位） */
  readonly waiting: boolean
}

/** 仓库派车所需的住址架、在途车与结算去重标记；整份入档 */
export interface SupplyState {
  readonly homes: readonly HomeSupply[]
  readonly carts: readonly HomeCartTrip[]
  /** 最近一次已结算损耗的整天序号 */
  readonly lastDecayDay: number
  /** 最近一次已做过整点派车检查的小时桶（`floor(seconds / 3600)`） */
  readonly lastCheckHour: number
}

export function emptyHomeSupply(coord: TileCoord): HomeSupply {
  return { coord, plank: 0, brick: 0, tools: 0, cloth: 0 }
}

export function homeSupplyAt(
  homes: readonly HomeSupply[],
  coord: TileCoord,
): HomeSupply | undefined {
  return homes.find((supply) => sameCoord(supply.coord, coord))
}

export function homeSupplyTotal(supply: HomeSupply): number {
  return supply.plank + supply.brick + supply.tools
}

/** 在架种类数：同种多件只算一种 */
export function homeSupplyKinds(supply: HomeSupply): number {
  let count = 0
  for (const kind of HOME_SUPPLY_KINDS) {
    if (supply[kind] > 0) count += 1
  }
  return count
}

/** 住民效率倍率：空架 1，每有一种资源 +5%（最多三种 +15%） */
export function supplyBonusOf(supply: HomeSupply | undefined): number {
  return supply === undefined ? 1 : 1 + HOME_SUPPLY_BONUS * homeSupplyKinds(supply)
}

/** 按住址坐标查住民效率倍率：找不到住址按 1 */
export function homeSupplyBonusOf(
  homes: readonly HomeSupply[],
  coord: TileCoord,
): number {
  return supplyBonusOf(homeSupplyAt(homes, coord))
}

export function supplySummaryOf(supply: HomeSupply): SupplySummary {
  return {
    plank: supply.plank,
    brick: supply.brick,
    tools: supply.tools,
    bonus: supplyBonusOf(supply),
  }
}

/** 享受料读数：逐种件数 + 心情求和增量（AGE IV 起展示） */
export interface LuxurySummary {
  readonly cloth: number
  readonly moodDelta: number
}

/** 享受料心情增量：逐种规则求和；cloth = 有布 +10 / 冬无布 −10 / 其余 0 */
export function luxuryMoodOf(supply: HomeSupply | undefined, winter: boolean): number {
  if (supply === undefined) return 0
  let delta = 0
  for (const kind of HOME_LUXURY_KINDS) {
    if (kind === 'cloth') {
      delta += supply.cloth > 0 ? CLOTH_MOOD_BONUS : winter ? -WINTER_COAT_MISS_PENALTY : 0
    }
  }
  return delta
}

export function luxurySummaryOf(supply: HomeSupply, winter: boolean): LuxurySummary {
  return { cloth: supply.cloth, moodDelta: luxuryMoodOf(supply, winter) }
}

/** 每天损耗结算的时刻（游戏秒）：当天 03:00 */
export function homeSupplyDecayAt(day: number): number {
  return day * DAY_GAME_SECONDS + HOME_SUPPLY_DECAY_HOUR * 3600
}

/**
 * 每日损耗：从现有件里确定性抽 2 件丢掉，不足 2 件全丢；空架不变。
 * 同一局、同一天、同一住址结果固定。
 */
export function decayHomeSupply(supply: HomeSupply, seed: number, day: number): HomeSupply {
  const items: HomeDeliverKind[] = []
  for (const kind of HOME_DELIVER_KINDS) {
    const count = supply[kind]
    for (let index = 0; index < count; index++) items.push(kind)
  }
  const removeCount = Math.min(HOME_SUPPLY_DECAY_PER_DAY, items.length)
  if (removeCount === 0) return supply
  const rng = mulberry32(
    mixSeed(seed, day, supply.coord.col, supply.coord.row, HOME_SUPPLY_DECAY_SALT),
  )
  const counts: Record<HomeDeliverKind, number> = {
    plank: supply.plank,
    brick: supply.brick,
    tools: supply.tools,
    cloth: supply.cloth,
  }
  for (let index = 0; index < removeCount; index++) {
    const picked = Math.floor(rng() * items.length)
    const [kind] = items.splice(picked, 1)
    if (kind !== undefined) counts[kind] -= 1
  }
  return { coord: supply.coord, ...counts }
}

export interface FillSupplyResult {
  readonly supply: HomeSupply
  readonly taken: Readonly<Record<HomeDeliverKind, number>>
}

/**
 * 用一座仓库现有的货补一座住址架：工具三种总量上限 3、cloth 单独上限 3；
 * 先补还没有的种类（每类 1 件），再按剩余空位顺序补满；受仓库现量与各自容量限制。
 * cloth 是否送由调用方在 available 里门控（AGE IV 起给量）。
 */
export function fillHomeSupply(
  supply: HomeSupply,
  available: Readonly<Record<HomeDeliverKind, number>>,
): FillSupplyResult {
  const counts: Record<HomeDeliverKind, number> = {
    plank: supply.plank,
    brick: supply.brick,
    tools: supply.tools,
    cloth: supply.cloth,
  }
  const left: Record<HomeDeliverKind, number> = { ...available }
  const taken: Record<HomeDeliverKind, number> = { plank: 0, brick: 0, tools: 0, cloth: 0 }
  let free = Math.max(0, HOME_SUPPLY_CAPACITY - homeSupplyTotal(supply))
  let clothFree = Math.max(0, HOME_SUPPLY_CAPACITY - supply.cloth)
  const take = (kind: HomeDeliverKind): boolean => {
    const room = kind === 'cloth' ? clothFree : free
    if (room <= 0 || left[kind] < 1) return false
    counts[kind] += 1
    left[kind] -= 1
    taken[kind] += 1
    if (kind === 'cloth') clothFree -= 1
    else free -= 1
    return true
  }
  for (const kind of HOME_DELIVER_KINDS) {
    if (counts[kind] === 0) take(kind)
  }
  for (const kind of HOME_SUPPLY_KINDS) {
    while (free > 0 && take(kind)) {
      // 按顺序把工具剩余空位补满
    }
  }
  while (clothFree > 0 && take('cloth')) {
    // 把 cloth 剩余空位补满
  }
  return { supply: { coord: supply.coord, ...counts }, taken }
}

/** 仓库到住址是否在送货半径内（六邻距离 ≤ 48，含边界） */
export function withinDeliveryRadius(warehouse: TileCoord, home: TileCoord): boolean {
  return hexDistance(warehouse, home) <= WAREHOUSE_DELIVERY_RADIUS
}

export interface HomeCartLegInput {
  readonly coord: TileCoord
  /** 从上一处（仓库或上一站）到这一站的路网格数 */
  readonly edges: number
  /** 这一段已按路面计时算好的游戏秒；缺省按 edges 的普通速度算 */
  readonly travelSeconds?: number
}

/** 按站序排时刻表：每站到达后停 30 分钟，最后一段回仓 */
export function scheduleHomeCartTrip(
  warehouse: TileCoord,
  legs: readonly HomeCartLegInput[],
  returnEdges: number,
  now: number,
  returnTravelSeconds?: number,
): HomeCartTrip {
  const stops: HomeCartStop[] = []
  let cursor = now
  for (const leg of legs) {
    const arriveAt = cursor + (leg.travelSeconds ?? cartTravelSeconds(leg.edges))
    const leaveAt = arriveAt + WAREHOUSE_DELIVERY_STOP_GAME_SECONDS
    stops.push({ coord: leg.coord, arriveAt, leaveAt })
    cursor = leaveAt
  }
  const backAt = cursor + (returnTravelSeconds ?? cartTravelSeconds(returnEdges))
  return { warehouse, stops, departAt: now, backAt }
}

/** 小车这一帧的位置段：没出发或已回仓交回 `null` */
export function homeCartProgressAt(trip: HomeCartTrip, now: number): HomeCartProgress | null {
  if (now < trip.departAt || now >= trip.backAt) return null
  let previous = trip.warehouse
  let cursor = trip.departAt
  for (const stop of trip.stops) {
    if (now < stop.arriveAt) {
      const span = stop.arriveAt - cursor
      return {
        from: previous,
        to: stop.coord,
        phase: span > 0 ? (now - cursor) / span : 1,
        waiting: false,
      }
    }
    if (now < stop.leaveAt) {
      return { from: stop.coord, to: stop.coord, phase: 1, waiting: true }
    }
    previous = stop.coord
    cursor = stop.leaveAt
  }
  const span = trip.backAt - cursor
  return {
    from: previous,
    to: trip.warehouse,
    phase: span > 0 ? (now - cursor) / span : 1,
    waiting: false,
  }
}

/**
 * 读档 / 开局的供给状态：旧档缺字段按「现存已建成住址补空架、无在途车」读；
 * 已有的住址条目保留存量，升级换格子（坐标不变）沿用原架。
 */
export function restoreSupplyState(
  saved: SupplyState | undefined,
  finishedHomeCoords: readonly TileCoord[],
  startSeconds: number,
): SupplyState {
  const day = Math.floor(startSeconds / DAY_GAME_SECONDS)
  const hour = Math.floor(startSeconds / 3600)
  // 缺字段的旧档：读档时已过当天损耗点就补算一次（lastDecayDay 退一天），否则从当天算起
  const missingDecayDay = startSeconds >= homeSupplyDecayAt(day) ? day - 1 : day
  return {
    homes: finishedHomeCoords.map((coord) => {
      const savedHome = saved?.homes.find((home) => sameCoord(home.coord, coord))
      // 旧档无 cloth 字段读 0
      return savedHome === undefined
        ? emptyHomeSupply(coord)
        : { ...savedHome, cloth: savedHome.cloth ?? 0 }
    }),
    carts: saved?.carts ?? [],
    lastDecayDay: saved?.lastDecayDay ?? missingDecayDay,
    lastCheckHour: saved?.lastCheckHour ?? hour,
  }
}
