/**
 * 服务范围：一座建筑够得着的地块格。
 *
 * 范围是以建筑为心的六边形圆盘，止于地块边缘 —— 图外的不算，水面照算
 * （渔场就立在水上，捞的是水格）。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import type { PlaceableBuilding } from '@src/game/core/construction'
import { hexDistance, neighbors, type TileCoord } from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import type { TileMap } from '@src/game/core/hex/tiles'

/**
 * 半径 `radius` 格以内的地块格（含中心那一格）。
 * 按外接方框扫，再按六边形距离筛；范围外的水域与图外自然被丢掉。
 */
export function coverageCells(
  center: TileCoord,
  radius: number,
  tiles: TileMap,
): TileCoord[] {
  const cells: TileCoord[] = []
  for (let row = center.row - radius; row <= center.row + radius; row++) {
    for (let col = center.col - radius; col <= center.col + radius; col++) {
      const cell = { col, row }
      if (hexDistance(center, cell) > radius) continue
      if (tiles.get(cell)?.inside !== true) continue
      cells.push(cell)
    }
  }
  return cells
}

/**
 * 这一座建筑的人和车够得着的落脚格：渔场立在水面上，用旁边的一格陆地；别的建筑就是自己。
 * 六邻里先挑能站人的空地（林子 / 石滩站不进去），都站不住才退到任意陆地；
 * 并列时按 row、再按 col，保证同一张图每次算到同一格。
 */
export function accessTileOf(
  coord: TileCoord,
  building: PlaceableBuilding,
  tiles: TileMap,
): TileCoord {
  if (building !== 'fishery') return coord
  let picked: TileCoord | null = null
  let pickedOpen = false
  for (const next of neighbors(coord.col, coord.row)) {
    const tile = tiles.get(next)
    if (tile === undefined || !tile.inside || isWaterTerrain(tile.terrain)) continue
    const open = isWalkable(tile)
    const better =
      picked === null ||
      (open && !pickedOpen) ||
      (open === pickedOpen &&
        (next.row < picked.row || (next.row === picked.row && next.col < picked.col)))
    if (!better) continue
    picked = next
    pickedOpen = open
  }
  return picked ?? coord
}
