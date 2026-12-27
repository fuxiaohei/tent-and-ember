/**
 * 可达性与路线：这一格从另一格走不走得到、沿哪条路走。
 *
 * 走的是**当前**的空地 —— 水面、树林、石滩、矿点都过不去；树砍了、石头采了
 * （`tiles.withoutElement`），这一格自然就通了。六边形六邻连通，走不到就是被
 * 地形围住了。目标格本身不要求是空地 —— 采到资源格的活儿最后一步踏进去；
 * 起点也不要求（人可以站在工位上出发）。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  neighbors,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import {
  isDepositElement,
  isForestElement,
  isStoneElement,
  type TileInfo,
  type TileMap,
} from '@src/game/core/hex/tiles'

/** 这一格走不走得过去：地块内的空地 */
export function isWalkable(tile: TileInfo | undefined): boolean {
  if (tile === undefined || !tile.inside) return false
  if (isWaterTerrain(tile.terrain)) return false
  if (isForestElement(tile.element)) return false
  if (isStoneElement(tile.element)) return false
  if (isDepositElement(tile.element)) return false
  return true
}

/**
 * 从 `from` 出发走得到的格子与步数（起点 0 步）：空地六邻连通。
 * 起点本身不要求是空地 —— 问的是「从落点往外走能到哪些格」。
 */
export function walkDistances(
  from: TileCoord,
  tiles: TileMap,
): ReadonlyMap<string, number> {
  const distances = new Map<string, number>([[tileKey(from), 0]])
  const queue: TileCoord[] = [from]
  for (let head = 0; head < queue.length; head++) {
    const nextDistance = distances.get(tileKey(queue[head]!))! + 1
    for (const next of neighbors(queue[head]!.col, queue[head]!.row)) {
      const key = tileKey(next)
      if (distances.has(key)) continue
      if (!isWalkable(tiles.get(next))) continue
      distances.set(key, nextDistance)
      queue.push(next)
    }
  }
  return distances
}

/**
 * 从 `origin` 走到 `targets` 里最近的一格：多目标 BFS，交回整条路线（含两头）。
 * 起点就在目标里交回 `[origin]`；一格都走不到交回空。
 * 目标格本身不要求是空地（工位最后一步踏进去），但中途只走空地。
 */
export function shortestWalk(
  origin: TileCoord,
  targets: readonly TileCoord[],
  tiles: TileMap,
): readonly TileCoord[] {
  const targetKeys = new Set(targets.map(tileKey))
  if (targetKeys.has(tileKey(origin))) return [origin]
  /** 每格是从哪一格走过来的；起点没有来路 */
  const parents = new Map<string, TileCoord | null>([[tileKey(origin), null]])
  const queue: TileCoord[] = [origin]
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!
    for (const next of neighbors(current.col, current.row)) {
      const key = tileKey(next)
      if (parents.has(key)) continue
      if (targetKeys.has(key)) {
        parents.set(key, current)
        return tracePath(parents, next)
      }
      if (!isWalkable(tiles.get(next))) continue
      parents.set(key, current)
      queue.push(next)
    }
  }
  return []
}

/** 从 BFS 的来路表退回到起点，再翻成正序 */
export function tracePath(
  parents: ReadonlyMap<string, TileCoord | null>,
  last: TileCoord,
): readonly TileCoord[] {
  const path: TileCoord[] = [last]
  let current = parents.get(tileKey(last)) ?? null
  while (current !== null) {
    path.push(current)
    current = parents.get(tileKey(current)) ?? null
  }
  return path.reverse()
}
