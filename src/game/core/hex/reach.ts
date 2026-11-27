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
import { isForestElement, isStoneElement, type TileInfo, type TileMap } from '@src/game/core/hex/tiles'

/** 这一格走不走得过去：地块内的空地 */
export function isWalkable(tile: TileInfo | undefined): boolean {
  if (tile === undefined || !tile.inside) return false
  if (isWaterTerrain(tile.terrain)) return false
  if (isForestElement(tile.element)) return false
  if (isStoneElement(tile.element)) return false
  return true
}

/** 从 `from` 走到 `to` 有没有路；两端点按空地算 */
export function hasPath(from: TileCoord, to: TileCoord, tiles: TileMap): boolean {
  if (sameCoord(from, to)) return true
  const seen = new Set<string>([tileKey(from)])
  const stack: TileCoord[] = [from]
  while (stack.length > 0) {
    const current = stack.pop()!
    for (const next of neighbors(current.col, current.row)) {
      const key = tileKey(next)
      if (seen.has(key)) continue
      if (!isWalkable(tiles.get(next))) continue
      if (sameCoord(next, to)) return true
      seen.add(key)
      stack.push(next)
    }
  }
  return false
}
