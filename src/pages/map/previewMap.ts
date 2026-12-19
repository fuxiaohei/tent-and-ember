/**
 * map 展示页专用的预计算地图：2×2 四块 base + 相邻边补丁一次性全拼好，
 * 方向固定顺时针。纯预览代码，不进游戏世界 / 存档；分块 / 补丁取自 `core/hex/parcels.ts`，
 * 这里只拼四块地各自的边界描边。
 */
import type { TerrainKind } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE, globalFrameOf, type MapSize } from '@src/game/core/hex/mapSize'
import {
  inFrame,
  localKey,
  decodeLocalKey,
  neighborCoord,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import type { MapShape } from '@src/game/core/hex/mapShape'
import type { TerrainMap } from '@src/game/core/hex/terrain'
import type { TileMap } from '@src/game/core/hex/tiles'
import type { MapProps } from '@src/game/core/hex/props'
import type { FishStock } from '@src/game/core/hex/fish'
import type { RoadLink } from '@src/game/core/hex/roads'
import { buildParcelLand, parcelGeometry, unlockCells } from '@src/game/core/hex/parcels'

export interface PreviewMapOptions {
  readonly seed: number
  readonly terrain: TerrainKind
  readonly size?: MapSize
}

export interface PreviewMap {
  readonly shape: MapShape
  readonly terrain: TerrainMap
  readonly tiles: TileMap
  readonly props: MapProps
  /** 预览用的鱼表：lake / deeplake 的 cap 与 current */
  readonly fish: ReadonlyMap<string, FishStock>
  /** 四块地（base + 补丁）各自的边界：相邻边界格连一圈泥痕，四块都描 */
  readonly border: readonly RoadLink[]
}

const keyOf = (frame: TileFrame, coord: TileCoord): number =>
  localKey(frame, coord.col, coord.row)
const coordOf = (frame: TileFrame, key: number): TileCoord => decodeLocalKey(frame, key)

/** 一块地的边界描边：有邻格在圈外的格算边界格，相邻的连成一圈 */
function parcelBorder(frame: TileFrame, focusKeys: ReadonlySet<number>): RoadLink[] {
  const isEdgeCell = (key: number): boolean => {
    const coord = coordOf(frame, key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      const nearKey = inFrame(frame, near.col, near.row) ? keyOf(frame, near) : -1
      if (!focusKeys.has(nearKey)) return true
    }
    return false
  }
  const border: RoadLink[] = []
  for (const key of focusKeys) {
    if (!isEdgeCell(key)) continue
    const coord = coordOf(frame, key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(frame, near.col, near.row)) continue
      const nearKey = keyOf(frame, near)
      if (nearKey <= key || !focusKeys.has(nearKey) || !isEdgeCell(nearKey)) continue
      border.push({ from: coord, to: near })
    }
  }
  return border
}

/** 组装展示地图：四块地的 base + 补丁 → 全局 shape / terrain / tiles / props */
export function buildPreviewMap(options: PreviewMapOptions): PreviewMap {
  const direction = 'cw' as const
  const size = options.size ?? DEFAULT_MAP_SIZE
  const frame = globalFrameOf(size)
  const geometry = parcelGeometry(options.seed, direction, size)
  const land = buildParcelLand({
    seed: options.seed,
    direction,
    size,
    owned: [...geometry.order],
    terrain: options.terrain,
  })
  const border = geometry.order.flatMap((_, step) =>
    parcelBorder(frame, unlockCells(geometry, step)),
  )
  return {
    shape: land.grid,
    terrain: land.terrain,
    tiles: land.tiles,
    props: land.props,
    fish: land.fish,
    border,
  }
}
