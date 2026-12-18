/**
 * 可达性：这一格从另一格走不走得到。
 *
 * 走的是**当前**的空地 —— 水面、树林、石滩都过不去；建筑不挡路（这一版几座帐篷都临着空地）。
 * 树砍了、石头采了，这一格换成没有元素的表（`tiles.withoutElement`），这里自然就通了。
 * 六边形六邻连通，走不到就是被地形围住了。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  neighbors,
  sameCoord,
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
 * 从 `from` 走到 `to` 有没有路：终点按空地算。
 * 终点是水面 / 林子 / 石滩 / 矿点时直接算走不到（渔场只从岸上看可达性）。
 */
export function hasPath(from: TileCoord, to: TileCoord, tiles: TileMap): boolean {
  if (sameCoord(from, to)) return true
  if (!isWalkable(tiles.get(to))) return false
  return shortestWalk(from, [to], tiles).length > 0
}

/**
 * 从 `from` 出发走得到的全部格（含起点）：空地六邻连通，水 / 林 / 石 / 矿点都不过。
 * 起点本身不要求是空地 —— 要问的是「落点往外走能到哪些格」。
 */
export function walkableRegion(from: TileCoord, tiles: TileMap): readonly TileCoord[] {
  const seen = new Set<string>([tileKey(from)])
  const region: TileCoord[] = [from]
  const queue: TileCoord[] = [from]
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!
    for (const next of neighbors(current.col, current.row)) {
      const key = tileKey(next)
      if (seen.has(key)) continue
      if (!isWalkable(tiles.get(next))) continue
      seen.add(key)
      region.push(next)
      queue.push(next)
    }
  }
  return region
}

/**
 * 从 `origin` 走到 `targets` 里最近的一格：多目标 BFS，交回整条路线（含起点）。
 * 起点就在目标里交回 `[origin]`；一格都走不到交回空。
 *
 * 目标格本身不要求是空地（铺路要把路接到水上的渔场 / 建筑格上），但中途只走空地。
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
