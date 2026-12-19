/**
 * 地图尺寸档：单块底图帧与 2×2 总图帧。
 * 老算法与老参数是 medium（32×40）；small（24×30）为新局默认。
 */
import type { TileFrame } from '@src/game/core/hex/coords'

export type MapSize = 'small' | 'medium'

export const DEFAULT_MAP_SIZE: MapSize = 'small'

export const MAP_SIZES: Readonly<Record<MapSize, TileFrame>> = {
  small: { cols: 24, rows: 30 },
  medium: { cols: 32, rows: 40 },
}

export const MAP_SIZE_IDS: readonly MapSize[] = ['small', 'medium']

export function isMapSize(value: unknown): value is MapSize {
  return value === 'small' || value === 'medium'
}

/** 单块底图帧 */
export function mapFrameOf(size: MapSize): TileFrame {
  return MAP_SIZES[size]
}

/** 2×2 总图帧 */
export function globalFrameOf(size: MapSize): TileFrame {
  const frame = MAP_SIZES[size]
  return { cols: frame.cols * 2, rows: frame.rows * 2 }
}

/** 帧 → 尺寸档（单块帧或 2×2 总图帧都认）；认不出返回 null */
export function mapSizeOfFrame(frame: TileFrame | undefined): MapSize | null {
  if (frame === undefined) return null
  return (
    MAP_SIZE_IDS.find((size) => {
      const local = MAP_SIZES[size]
      const global = globalFrameOf(size)
      return (
        (local.cols === frame.cols && local.rows === frame.rows) ||
        (global.cols === frame.cols && global.rows === frame.rows)
      )
    }) ?? null
  )
}
