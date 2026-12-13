/**
 * map 展示页专用的预计算地图：2×2 四块 base + 相邻边补丁，只 owned 的块生效。
 * 纯预览代码，不进游戏世界 / 存档；分块 / 补丁 / 显形序都取自 `core/hex/parcels.ts`，
 * 这里只拼展示用的边界描边与焦点选择。
 */
import type { TerrainKind } from '@src/game/core/balance'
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
import {
  GLOBAL_FRAME,
  buildParcelLand,
  parcelGeometry,
  unlockCells,
  unlockReveal,
} from '@src/game/core/hex/parcels'

export interface PreviewMapOptions {
  readonly seed: number
  readonly terrain: TerrainKind
  /** 解锁顺序绕圈：cw 0→1→2→3（第二块右上），ccw 0→3→2→1（第二块左下） */
  readonly direction: 'cw' | 'ccw'
  /** 已解锁块数 1–4 */
  readonly unlockedCount: number
  /** 解锁时是否带连接补丁 */
  readonly patch: boolean
  /** 补丁里是否清出一条可走走廊（默认 true；关掉可看原始地形） */
  readonly clearPath?: boolean
}

export interface PreviewMap {
  readonly shape: MapShape
  readonly terrain: TerrainMap
  readonly tiles: TileMap
  readonly props: MapProps
  /** 预览用的鱼表：lake / deeplake 的 cap 与 current */
  readonly fish: ReadonlyMap<string, FishStock>
  readonly owned: readonly number[]
  /** 已生效补丁的格子 */
  readonly patchCells: readonly TileCoord[]
  /** 焦点新块（base + 补丁）的边界：相邻边界格连一圈泥痕当描边，看它是怎么圈的 */
  readonly border: readonly RoadLink[]
  /** 焦点新块的浮现顺序：从接缝（贴着已拥有陆地的格）往外一浪一浪，解锁动画按它一片片给 */
  readonly newCells: readonly TileCoord[]
  /** 逐格显形：世界点 → 显形序（-1 = 常显的旧图），交给场景做淡入 */
  readonly revealOf: (x: number, z: number) => number
  /** 焦点新块的格心：解锁动画的镜头目标 */
  readonly center: TileCoord
}

const keyOf = (coord: TileCoord): number => localKey(GLOBAL_FRAME, coord.col, coord.row)
const coordOf = (key: number): TileCoord => decodeLocalKey(GLOBAL_FRAME, key)

/** 组装展示地图：owned 块的 base + 生效补丁 → 全局 shape / terrain / tiles / props */
export function buildPreviewMap(options: PreviewMapOptions): PreviewMap {
  const geometry = parcelGeometry(options.seed, options.direction)
  const order = geometry.order
  const count = Math.min(Math.max(Math.round(options.unlockedCount), 1), order.length)
  const owned = order.slice(0, count)
  const land = buildParcelLand({
    seed: options.seed,
    direction: options.direction,
    owned,
    terrain: options.terrain,
    patch: options.patch,
    clearPath: options.clearPath,
  })
  // 焦点步 = 本次解锁的新块；还没解锁先预览第一步（描边照画，看它是怎么圈的）
  const stage = Math.min(Math.max(count - 1, 1), order.length - 1)
  const reveal = unlockReveal(geometry, stage)
  const focusKeys = unlockCells(geometry, stage)
  const patchCells =
    options.patch === false
      ? []
      : geometry.patchSteps
          .slice(0, count - 1)
          .flatMap((patch) => [...patch].map(coordOf))

  // 焦点新块（base + 补丁）的边界描边：有邻格在圈外的格算边界格，相邻的连成一圈
  const isEdgeCell = (key: number): boolean => {
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      const nearKey = inFrame(GLOBAL_FRAME, near.col, near.row) ? keyOf(near) : -1
      if (!focusKeys.has(nearKey)) return true
    }
    return false
  }
  const border: RoadLink[] = []
  for (const key of focusKeys) {
    if (!isEdgeCell(key)) continue
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
      const nearKey = keyOf(near)
      if (nearKey <= key || !focusKeys.has(nearKey) || !isEdgeCell(nearKey)) continue
      border.push({ from: coord, to: near })
    }
  }

  return {
    shape: land.grid,
    terrain: land.terrain,
    tiles: land.tiles,
    props: land.props,
    fish: land.fish,
    owned,
    patchCells,
    border,
    newCells: reveal.newCells,
    revealOf: reveal.revealOf,
    center: reveal.center,
  }
}
