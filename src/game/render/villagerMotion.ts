/**
 * 村民走位的纯计算：格子站位、路线取点、车道让位。
 * 只认坐标与数字，不碰场景对象。
 */
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import { slotOffset } from '@src/game/core/villagers'

type Point = { readonly x: number; readonly z: number }

/** 一格里的站位 → 世界坐标 */
export function spotPoint(coord: TileCoord, slot: number, seed: number): Point {
  const center = tileCenter(coord.col, coord.row)
  const offset = slotOffset(slot, seed)
  return { x: center.x + offset.x, z: center.z + offset.z }
}

/** 路线 `t`（0~1）那一段的位置与朝向：按段均分 */
export function routePointAt(
  points: readonly Point[],
  t: number,
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const head = points[0] ?? { x: 0, z: 0 }
  if (points.length < 2) return { x: head.x, z: head.z, yaw: 0 }
  const scaled = Math.min(0.999999, Math.max(0, t)) * (points.length - 1)
  const at = Math.floor(scaled)
  const f = scaled - at
  const a = points[at]!
  const b = points[at + 1] ?? a
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    yaw: Math.atan2(b.x - a.x, b.z - a.z),
  }
}

/** 格心 */
export function centerOf(coord: TileCoord): Point {
  const center = tileCenter(coord.col, coord.row)
  return { x: center.x, z: center.z }
}

/** 走路者推进所需的最小状态：`Walker` 结构上满足它 */
export interface LaneWalker {
  timer: number
  duration: number
  from: Point
  to: Point
  route: { readonly length: number }
  routeIndex: number
  x: number
  z: number
}

/**
 * 沿 `from → to` 走一小段，`sideOf` 给这一段的横向让位。
 * 交回走完没有与这一段的朝向；位置写回 walker，朝向由调用方决定何时落到 group 上。
 */
export function advanceLane(
  walker: LaneWalker,
  seconds: number,
  sideOf: (t: number, last: boolean) => number,
): { readonly done: boolean; readonly yaw: number } {
  walker.timer += seconds
  const t = Math.min(1, walker.timer / walker.duration)
  const dx = walker.to.x - walker.from.x
  const dz = walker.to.z - walker.from.z
  const length = Math.hypot(dx, dz) || 1
  const side = sideOf(t, walker.routeIndex === walker.route.length - 1)
  walker.x = walker.from.x + dx * t + (-dz / length) * side
  walker.z = walker.from.z + dz * t + (dx / length) * side
  return { done: t >= 1, yaw: Math.atan2(dx, dz) }
}
