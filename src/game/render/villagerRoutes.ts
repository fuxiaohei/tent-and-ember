/**
 * 村民的路线与站位：住址外圈、上工、采集、推车折线。
 *
 * 全是纯函数；路网 / 格子表 / 树表由调用方传入，方便测试与复用。
 */
import {
  GAME_SECONDS_PER_REAL_SECOND,
  STONE_ROAD_SPEED,
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import { clamp01 } from '@src/game/core/math'
import { hexDistance, neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import { hasRoadLink, routeBetween, type RoadLink } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { MapProps } from '@src/game/core/hex/props'
import { isQuarryBuilding, type PlaceableBuilding } from '@src/game/core/construction'
import { homeRingWalk } from '@src/game/core/villagers'
import { centerOf } from '@src/game/render/villagerMotion'

/** 上工路线每走一格用多少场景秒：跟世界的到岗时间同一个来源，赶路比闲逛快 */
export const EDGE_SECONDS =
  VILLAGER_TILE_GAME_SECONDS / GAME_SECONDS_PER_REAL_SECOND / VILLAGER_WORK_WALK_MULTIPLIER

/** 这一格走多少场景秒：石板路科技在路面边上按 STONE_ROAD_SPEED 缩短 */
export function edgeSecondsOf(
  from: TileCoord,
  to: TileCoord,
  roads: readonly RoadLink[],
  stoneRoads: boolean,
): number {
  if (stoneRoads && hasRoadLink(from, to, roads)) return EDGE_SECONDS / STONE_ROAD_SPEED
  return EDGE_SECONDS
}

/** 伐木场出门点：离场子格心多远（站在帐篷外、朝目标那一侧） */
const SITE_EXIT_RADIUS = 0.6
/** 上工路线上的横向车道：两个工人一左一右，半路上不叠在一条线上 */
const WORK_LANE = 0.16

/** 收工回家走的路：沿路网从 `start` 回住址；路网断了就直连 */
export function homeRoute(
  start: TileCoord,
  home: TileCoord,
  roads: readonly RoadLink[],
  tiles: TileMap,
): readonly TileCoord[] {
  if (sameCoord(start, home)) return [home]
  const route = routeBetween(start, home, roads, tiles, false)
  return route.length > 0 ? route : [start, home]
}

/**
 * 上班路线：脚下这一格 → 绕自家外圈 → 沿路到工地。
 * 住址那一格自己不走 —— 相邻两格的直线不穿帐篷，从家里起步也从朝下一格的那一侧出来。
 */
export function workRoute(
  start: TileCoord,
  home: TileCoord,
  target: TileCoord,
  roads: readonly RoadLink[],
  tiles: TileMap,
): readonly TileCoord[] {
  if (sameCoord(start, target)) return [start]
  const base = routeBetween(home, target, roads, tiles, false)
  if (base.length === 0) return [start, target]
  // 已经在家里：跳过格心，直接朝路上那一格走
  if (sameCoord(start, home)) return [start, ...base.slice(1)]
  const first = base[1]
  if (first === undefined) return [start, ...base]
  // 住址的邻格之间只走外圈，不从家里穿过去
  const ring = homeRingWalk(home, start, first, tiles)
  return ring.length > 0 ? [...ring, ...base.slice(2)] : [start, ...base]
}

/** 上工路线每走一格用多少场景秒：跟世界的到岗时间同一个来源，赶路比闲逛快 */
/** 伐木场出门点：场子格朝目标那一侧的边缘，人朝外（不穿帐篷） */
export function leaveSitePoint(
  coord: TileCoord,
  toward: { readonly x: number; readonly z: number },
  radius = SITE_EXIT_RADIUS,
): { readonly x: number; readonly z: number; readonly yaw: number } {
  const center = centerOf(coord)
  const dx = toward.x - center.x
  const dz = toward.z - center.z
  const length = Math.hypot(dx, dz) || 1
  const x = center.x + (dx / length) * radius
  const z = center.z + (dz / length) * radius
  return { x, z, yaw: Math.atan2(dx, dz) }
}

/** 折线上 `t` 处的位置与朝向（0 = 场子，1 = 营地） */
export function pathPointAt(
  points: readonly { readonly x: number; readonly z: number }[],
  t: number,
): { readonly x: number; readonly z: number; readonly yaw: number; readonly length: number } {
  if (points.length < 2) {
    const only = points[0] ?? { x: 0, z: 0 }
    return { x: only.x, z: only.z, yaw: 0, length: 0 }
  }
  const lengths: number[] = []
  let total = 0
  for (let index = 1; index < points.length; index++) {
    const length = Math.hypot(
      points[index]!.x - points[index - 1]!.x,
      points[index]!.z - points[index - 1]!.z,
    )
    lengths.push(length)
    total += length
  }
  let remaining = clamp01(t) * total
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]!
    if (remaining <= length || index === lengths.length - 1) {
      const a = points[index]!
      const b = points[index + 1]!
      const ratio = length > 0 ? Math.min(1, remaining / length) : 0
      return {
        x: a.x + (b.x - a.x) * ratio,
        z: a.z + (b.z - a.z) * ratio,
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
        length: total,
      }
    }
    remaining -= length
  }
  const last = points[points.length - 1]!
  return { x: last.x, z: last.z, yaw: 0, length: total }
}

/** 这一格里的树 / 石头：砍树对着树、采石对着石头 */
export function targetsOf(
  coord: TileCoord,
  building: PlaceableBuilding,
  props: MapProps,
): readonly { readonly x: number; readonly z: number }[] {
  return building === 'plantation'
    ? []
    : (isQuarryBuilding(building) ? props.rocks : props.trees).filter((item) =>
        sameCoord(item, coord),
      )
}

/** 采集动作与手里的家伙：伐木场是斧子、采石场是镐、种植园是莓篓 */
export function gatherPoseOf(building: PlaceableBuilding): 'chop' | 'quarry' | 'harvest' {
  return building === 'plantation' ? 'harvest' : isQuarryBuilding(building) ? 'quarry' : 'chop'
}

/**
 * 采集目标格本身站不进去（林地格不算空地），路线先走到它旁边能站的一格，
 * 最后一段再从那儿迈到采集位上。
 */
export function approachTile(target: TileCoord, from: TileCoord, tiles: TileMap): TileCoord | null {
  let picked: TileCoord | null = null
  let best = Infinity
  for (const next of neighbors(target.col, target.row)) {
    if (!isWalkable(tiles.get(next))) continue
    const distance = hexDistance(from, next)
    if (distance < best) {
      picked = next
      best = distance
    }
  }
  return picked
}

/** 采集路线：先走土路，再退最短空地，实在没路就直连 */
export function harvestRoute(
  start: TileCoord,
  target: TileCoord,
  roads: readonly RoadLink[],
  tiles: TileMap,
): readonly TileCoord[] {
  if (sameCoord(start, target)) return [start]
  const goal = isWalkable(tiles.get(target))
    ? target
    : (approachTile(target, start, tiles) ?? target)
  const path = routeBetween(start, goal, roads, tiles)
  return sameCoord(path[path.length - 1]!, target) ? path : [...path, target]
}

/** 工人走在路线的哪一侧：一左一右，两个工位各占一条车道 */
export function workLaneOf(workSlot: number): number {
  return workSlot === 0 ? -WORK_LANE : WORK_LANE
}
