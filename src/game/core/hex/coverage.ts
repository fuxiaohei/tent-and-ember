/**
 * 采集范围：一个工位锚点够得着的地块格。
 *
 * 范围是以锚点为心的六边形圆盘，止于地块边缘 —— 图外的不算，水面照算
 * （渔场就立在水上，捞的是水格）。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { hexDistance, type TileCoord } from '@src/game/core/hex/coords'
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
