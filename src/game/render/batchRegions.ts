/**
 * 合批区域：按座数决定每轴切几块，区域号由格子坐标算。
 *
 * 建筑与院树共用这一套：48 座以内一块（当前存档量级），192 座以内 2×2，再多 3×3。
 * 阈值按「一个区域一次重建 8~10ms」实测定的，见 `docs/plan/0.2.16-3-drawcalls-regions.md`。
 */
import type { TileCoord, TileFrame } from '@src/game/core/hex/coords'

/** 一档最多几座 / 再多就切细：区域号在 [0, count²) 里 */
const REGION_LIMIT_LOW = 48
const REGION_LIMIT_HIGH = 192

/** 每轴切几块：1 / 2 / 3 */
export function regionCountOf(places: number): number {
  return places <= REGION_LIMIT_LOW ? 1 : places <= REGION_LIMIT_HIGH ? 2 : 3
}

/** 格子落在哪一块：按坐标占整张图的比例切，钳在最后一格 */
export function regionOf(coord: TileCoord, frame: TileFrame, count: number): number {
  const column = Math.min(count - 1, Math.floor((coord.col * count) / frame.cols))
  const row = Math.min(count - 1, Math.floor((coord.row * count) / frame.rows))
  return column + row * count
}
