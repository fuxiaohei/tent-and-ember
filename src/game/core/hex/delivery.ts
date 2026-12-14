/**
 * 生产建筑上交：一车资源白天由场子送到最近的仓储（基础营地或仓库）。
 *
 * 一趟车在世界上只有三个时刻（出发 / 到仓储 / 回到场里），走位由渲染层按同一份时刻插值，
 * 所以暂停、倍率、切后台回来都不会和画面对不上。全是纯函数。
 */
import {
  CART_DELIVERY_MAX_EDGES,
  CART_DEPART_JITTER,
  CART_LOAD,
  VILLAGER_CART_WALK_MULTIPLIER,
  VILLAGER_TILE_GAME_SECONDS,
} from '@src/game/core/balance'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { hexDistance, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { clamp01 } from '@src/game/core/math'
import type { ResourceKind, ResourceStock } from '@src/game/core/resources'

/** 一座有整份库存的仓储：补料从这里搬 */
export interface StockStore {
  readonly coord: TileCoord
  readonly stock: ResourceStock
}

/** 在途的一车：从哪座场出发、送到哪座仓储、装了多少、三个时刻 */
export interface CartTrip {
  readonly camp: TileCoord
  /** 这一车送到哪一格：基础营地或仓库 */
  readonly dest: TileCoord
  /** 这一车拉的是什么：伐木场是木头、采石场是石头 */
  readonly kind: ResourceKind
  readonly load: number
  readonly departAt: number
  readonly arriveAt: number
  /** 卸完货走回场里的时刻 */
  readonly backAt: number
  /** 已经结算过：同一车不会加两次 */
  readonly delivered: boolean
}

/** 一座能收货的仓储：坐标、合计上限、现量合计 */
export interface StoreOption {
  readonly coord: TileCoord
  readonly capacity: number
  readonly total: number
}

/**
 * 挑这一车去哪座仓储：只要还装得下一车，取路网格数最少的那座；一样近保传入顺序
 * （营地在前、仓库按建造先后）。超过 `CART_DELIVERY_MAX_EDGES` 格的不接（太远不送，
 * 货留在场里按满处理）；都装不下或都太远交回 `null`。
 */
export function pickStoreForCart(
  options: readonly StoreOption[],
  load: number,
  edgesTo: (coord: TileCoord) => number,
): StoreOption | null {
  let picked: StoreOption | null = null
  let best = Infinity
  for (const option of options) {
    if (option.capacity - option.total < load) continue
    const edges = edgesTo(option.coord)
    if (edges > CART_DELIVERY_MAX_EDGES) continue
    if (edges < best) {
      picked = option
      best = edges
    }
  }
  return picked
}

/**
 * 补料来源：该原料余额超过一车（`load`）的仓储里取最近的，并列按 row、再按 col。
 * 超过 `CART_DELIVERY_MAX_EDGES` 格的不取（按六邻距，送仓那把按路距）；都拿不出一车就交回 `null`。
 */
export function pickStockSource(
  coord: TileCoord,
  stores: readonly StockStore[],
  kind: ResourceKind,
  load: number,
): TileCoord | null {
  let best: StockStore | null = null
  for (const store of stores) {
    if (store.stock[kind] <= load) continue
    if (hexDistance(coord, store.coord) > CART_DELIVERY_MAX_EDGES) continue
    if (best === null) {
      best = store
      continue
    }
    const distance = hexDistance(coord, store.coord)
    const bestDistance = hexDistance(coord, best.coord)
    if (distance !== bestDistance) {
      if (distance < bestDistance) best = store
      continue
    }
    if (store.coord.row !== best.coord.row) {
      if (store.coord.row < best.coord.row) best = store
      continue
    }
    if (store.coord.col < best.coord.col) best = store
  }
  return best === null ? null : best.coord
}

/** 资源趋势的采样间隔：每过一个游戏小时把持有量合计抄进 `past` */
export const RESOURCE_TREND_GAME_SECONDS = 60 * 60

/** 推车每格的游戏秒：推车按闲逛的 1.5 倍速度走 */
export const CART_EDGE_GAME_SECONDS = VILLAGER_TILE_GAME_SECONDS / VILLAGER_CART_WALK_MULTIPLIER

/** 走一格要多少游戏秒 */
export function cartTravelSeconds(edges: number): number {
  const steps = Math.max(1, edges)
  return steps * CART_EDGE_GAME_SECONDS
}

/** 发车门槛随机的盐：换一档不会和别的随机域撞在一起 */
export const CART_DEPART_SEED_SALT = 5291

/** 发车顺序随机的盐：换一档不会和别的随机域撞在一起 */
export const CART_QUEUE_SEED_SALT = 7331

/**
 * 下一次发车的门槛：一车量..一车量+2 里随机挑一个，一车仍装一车量。
 * 同一局、同一场、同一时刻永远同值，方便回放与测试。
 */
export function cartDepartThreshold(
  mapSeed: number,
  at: number,
  camp: TileCoord,
  load = CART_LOAD,
): number {
  const random = mulberry32(mixSeed(mapSeed, at, camp.col, camp.row, CART_DEPART_SEED_SALT))
  return load + Math.floor(random() * (CART_DEPART_JITTER + 1))
}

/**
 * 发车候选的随机序：同一局同一刻永远同序，方便回放与测试。
 * 空位只够一车时由这个序决定谁先发。
 */
export function cartQueueOrder<T>(mapSeed: number, at: number, items: readonly T[]): T[] {
  const random = mulberry32(mixSeed(mapSeed, at, CART_QUEUE_SEED_SALT))
  const queue = [...items]
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const picked = queue[i]!
    queue[i] = queue[j]!
    queue[j] = picked
  }
  return queue
}

/**
 * 把在途车的货算进仓储占用：发车那一刻就扣空位，到货只是转成实账。
 * 只算还没到货的车（已送达的货已经在仓储账上）。
 */
export function storeOptionsWithInFlight(
  options: readonly StoreOption[],
  carts: readonly CartTrip[],
): StoreOption[] {
  return options.map((option) => ({
    ...option,
    total:
      option.total +
      carts
        .filter((trip) => !trip.delivered && sameCoord(trip.dest, option.coord))
        .reduce((sum, trip) => sum + trip.load, 0),
  }))
}

/** 发车：记下三个时刻，`now` 是发车那一刻的游戏秒 */
export function startCartTrip(
  camp: TileCoord,
  dest: TileCoord,
  kind: ResourceKind,
  load: number,
  now: number,
  edges: number,
  travelSeconds = cartTravelSeconds(edges),
): CartTrip {
  const travel = travelSeconds
  const arriveAt = now + travel
  return {
    camp,
    dest,
    kind,
    load,
    departAt: now,
    arriveAt,
    backAt: arriveAt + travel,
    delivered: false,
  }
}

/**
 * 这一趟走到哪一步：
 * 去程返回 `returning: false` 与 0~1 的进度；回程返回 `returning: true`。
 * 还没出发或者已经回到场里交出 `null`。
 */
export function cartProgressAt(
  trip: CartTrip,
  now: number,
): { readonly phase: number; readonly returning: boolean } | null {
  if (now < trip.departAt) return null
  if (now < trip.arriveAt) {
    const span = trip.arriveAt - trip.departAt
    const phase = span > 0 ? (now - trip.departAt) / span : 1
    return { phase: clamp01(phase), returning: false }
  }
  if (now < trip.backAt) {
    const span = trip.backAt - trip.arriveAt
    const phase = span > 0 ? (now - trip.arriveAt) / span : 1
    return { phase: clamp01(phase), returning: true }
  }
  return null
}
