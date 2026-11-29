/**
 * 生产建筑上交：一车资源白天由场子送到最近的仓储（基础营地或仓库）。
 *
 * 一趟车在世界上只有三个时刻（出发 / 到仓储 / 回到场里），走位由渲染层按同一份时刻插值，
 * 所以暂停、倍率、切后台回来都不会和画面对不上。全是纯函数。
 */
import {
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import type { TileCoord } from '@src/game/core/hex/coords'
import { clamp01 } from '@src/game/core/math'
import type { ResourceKind } from '@src/game/core/resources'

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
 * 挑这一车去哪座仓储：只要还装得下一车，取路网格数最少的那座；
 * 一样近保传入顺序（营地在前、仓库按建造先后）。都装不下返回 `null`。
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
    if (edges < best) {
      picked = option
      best = edges
    }
  }
  return picked
}

/** 仓储趋势的采样间隔：每过一个游戏小时把现量抄进 `past` */
export const STORAGE_TREND_GAME_SECONDS = 60 * 60

/** 走一格要多少游戏秒：与工人到岗同一套刻度（赶路按倍数加快） */
export function cartTravelSeconds(edges: number): number {
  const steps = Math.max(1, edges)
  return (steps * VILLAGER_TILE_GAME_SECONDS) / VILLAGER_WORK_WALK_MULTIPLIER
}

/** 发车：记下三个时刻，`now` 是发车那一刻的游戏秒 */
export function startCartTrip(
  camp: TileCoord,
  dest: TileCoord,
  kind: ResourceKind,
  load: number,
  now: number,
  edges: number,
): CartTrip {
  const travel = cartTravelSeconds(edges)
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
