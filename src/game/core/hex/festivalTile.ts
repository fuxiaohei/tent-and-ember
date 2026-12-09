/**
 * 节庆中心落在哪：营地旁第一块能落脚的空地（走得通、没建筑、没商队旗标）。
 * 顺序固定，同一张图永远同一格；都占着就落回营地那一格。
 * 围欢站位：中心 1~3 圈能落脚的空格，每格 3 人，先近后远。
 */
import {
  hexDistance,
  neighbors,
  sameCoord,
  tileCenter,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import type { TileMap } from '@src/game/core/hex/tiles'

export function festivalTileOf(
  camp: TileCoord,
  tiles: TileMap,
  sites: readonly { readonly coord: TileCoord }[],
  post: TileCoord | null = null,
): TileCoord {
  for (const next of neighbors(camp.col, camp.row)) {
    if (!isWalkable(tiles.get(next))) continue
    if (sites.some((site) => sameCoord(site.coord, next))) continue
    if (post !== null && sameCoord(next, post)) continue
    return next
  }
  return camp
}

/** 一格站 3 人 */
export const FESTIVAL_SLOTS_PER_TILE = 3
/** 围欢最远站到几圈 */
export const FESTIVAL_RING_MAX = 3

/** 围欢站位：哪一格、格内第几个位置 */
export interface FestivalSpot {
  readonly coord: TileCoord
  readonly slot: number
}

/**
 * 围欢站位表：中心 1~3 圈的空格（不站建筑格含附属格、树石格、水里、商队旗标格），每格 3 人。
 * 先近后远、同圈按方位排 —— 同一张图、同一场永远同一份表。
 */
export function festivalSpotsOf(
  center: TileCoord,
  tiles: TileMap,
  sites: readonly { readonly coord: TileCoord; readonly annexes?: readonly TileCoord[] }[],
  post: TileCoord | null = null,
): readonly FestivalSpot[] {
  const blocked = (coord: TileCoord): boolean =>
    sites.some(
      (site) =>
        sameCoord(site.coord, coord) ||
        (site.annexes?.some((annex) => sameCoord(annex, coord)) ?? false),
    ) || (post !== null && sameCoord(post, coord))
  const spots: FestivalSpot[] = []
  const from = tileCenter(center.col, center.row)
  for (let distance = 1; distance <= FESTIVAL_RING_MAX; distance++) {
    const ring: { coord: TileCoord; angle: number }[] = []
    for (let dcol = -distance; dcol <= distance; dcol++) {
      for (let drow = -distance; drow <= distance; drow++) {
        const coord = { col: center.col + dcol, row: center.row + drow }
        if (hexDistance(center, coord) !== distance) continue
        if (!isWalkable(tiles.get(coord)) || blocked(coord)) continue
        const at = tileCenter(coord.col, coord.row)
        ring.push({ coord, angle: Math.atan2(at.z - from.z, at.x - from.x) })
      }
    }
    ring.sort((a, b) => a.angle - b.angle)
    for (const { coord } of ring) {
      for (let slot = 0; slot < FESTIVAL_SLOTS_PER_TILE; slot++) {
        spots.push({ coord, slot })
      }
    }
  }
  return spots
}
