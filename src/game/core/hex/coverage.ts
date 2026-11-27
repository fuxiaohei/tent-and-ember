/**
 * 服务范围：一座建筑够得着的地块格。
 *
 * 范围是以建筑为心的六边形圆盘，止于地块边缘 —— 水面与图外的不算，
 * 所以在海岸边落下时范围会缺一角，正好落在岸边。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  hexDistance,
  type TileCoord,
} from '@src/game/core/hex/coords'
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
