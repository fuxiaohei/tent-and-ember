/**
 * map 展示页专用的预计算地图：2×2 四块 base + 相邻边补丁，只 owned 的块生效。
 * 纯预览代码，不进游戏世界 / 存档；主岛（块 0）用原 seed 原帧生成，逐格与默认图一致。
 * 补丁算法照 `docs/plan/0.4.0-1-expanded-map.md`：多源 BFS 穿空地 → 最短路径 → 两侧扩 4 圈 → 只填空地。
 */
import { TERRAIN_PROFILES, type TerrainKind } from '@src/game/core/balance'
import {
  inFrame,
  localKey,
  decodeLocalKey,
  neighborCoord,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import type { TerrainMap, TerrainTile } from '@src/game/core/hex/terrain'
import { buildTileMap, type TileMap } from '@src/game/core/hex/tiles'
import { buildCovers } from '@src/game/core/hex/trees'
import { buildMapProps, type MapProps } from '@src/game/core/hex/props'

/** 总图 2×2：左上 / 右上 / 右下 / 左下 */
export const GLOBAL_FRAME: TileFrame = { cols: GRID_FRAME.cols * 2, rows: GRID_FRAME.rows * 2 }
const ORIGINS: readonly TileCoord[] = [
  { col: 0, row: 0 },
  { col: GRID_FRAME.cols, row: 0 },
  { col: GRID_FRAME.cols, row: GRID_FRAME.rows },
  { col: 0, row: GRID_FRAME.rows },
]

export interface PreviewMapOptions {
  readonly seed: number
  readonly terrain: TerrainKind
  /** 顺时针第二块 = 右上；逆时针 = 左下 */
  readonly direction: 'cw' | 'ccw'
  /** 是否已解锁第二块 */
  readonly unlocked: boolean
  /** 解锁时是否带连接补丁 */
  readonly patch: boolean
}

export interface PreviewMap {
  readonly shape: MapShape
  readonly terrain: TerrainMap
  readonly tiles: TileMap
  readonly props: MapProps
  readonly owned: readonly number[]
  readonly patchCells: readonly TileCoord[]
}

const keyOf = (coord: TileCoord): number => localKey(GLOBAL_FRAME, coord.col, coord.row)
const coordOf = (key: number): TileCoord => decodeLocalKey(GLOBAL_FRAME, key)

/** 四块 base（全局坐标键集合）；块 0 用原 seed，与默认单块图逐格一致 */
function parcelBases(seed: number): readonly ReadonlySet<number>[] {
  return ORIGINS.map((origin, index) => {
    const local = shapeMap(GRID_FRAME, seed + index)
    const set = new Set<number>()
    for (const cell of local.cells) {
      set.add(keyOf({ col: cell.col + origin.col, row: cell.row + origin.row }))
    }
    return set
  })
}

/** 连接补丁：从 A 的空地邻格多源 BFS 穿空地到 B 的空地邻格，路径两侧扩 4 圈，只填空地 */
function connect(a: ReadonlySet<number>, b: ReadonlySet<number>, allBase: ReadonlySet<number>): Set<number> {
  const emptyNeighbors = (base: ReadonlySet<number>): number[] => {
    const out: number[] = []
    for (const key of base) {
      const coord = coordOf(key)
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
        const nearKey = keyOf(near)
        if (!allBase.has(nearKey)) out.push(nearKey)
      }
    }
    return out
  }
  const goals = new Set(emptyNeighbors(b))
  const parent = new Map<number, number>()
  const queue: number[] = []
  for (const key of emptyNeighbors(a)) {
    if (!parent.has(key)) {
      parent.set(key, -1)
      queue.push(key)
    }
  }
  let found = -1
  for (let head = 0; head < queue.length && found < 0; head++) {
    const key = queue[head]!
    if (goals.has(key)) {
      found = key
      break
    }
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
      const nearKey = keyOf(near)
      if (allBase.has(nearKey) || parent.has(nearKey)) continue
      parent.set(nearKey, key)
      queue.push(nearKey)
    }
  }
  const patch = new Set<number>()
  if (found < 0) return patch
  for (let key = found; key >= 0; key = parent.get(key)!) patch.add(key)
  // 路径向两侧扩 4 圈，只填空地
  let ring = [...patch]
  for (let round = 0; round < 4; round++) {
    const next: number[] = []
    for (const key of ring) {
      const coord = coordOf(key)
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
        const nearKey = keyOf(near)
        if (allBase.has(nearKey) || patch.has(nearKey)) continue
        patch.add(nearKey)
        next.push(nearKey)
      }
    }
    ring = next
  }
  return patch
}

/** 组装展示地图：owned 块的 base + 生效补丁 → 全局 shape / terrain / tiles / props */
export function buildPreviewMap(options: PreviewMapOptions): PreviewMap {
  const bases = parcelBases(options.seed)
  const allBase = new Set<number>()
  for (const base of bases) for (const key of base) allBase.add(key)
  const second = options.direction === 'cw' ? 1 : 3
  const owned = options.unlocked ? [0, second] : [0]
  const patchCells =
    options.unlocked && options.patch ? [...connect(bases[0]!, bases[second]!, allBase)].map(coordOf) : []

  const inside = new Set<number>()
  for (const id of owned) for (const key of bases[id]!) inside.add(key)
  for (const cell of patchCells) inside.add(keyOf(cell))

  // 每块用自己的 seed 在本地帧生成地形再平移合并：主岛与默认图逐格一致
  const tiles: TerrainTile[] = []
  for (const id of owned) {
    const origin = ORIGINS[id]!
    const local = shapeMap(GRID_FRAME, options.seed + id)
    const localTerrain = buildTerrain(
      GRID_FRAME,
      local.inside,
      options.seed + id,
      TERRAIN_PROFILES[options.terrain],
    )
    for (const tile of localTerrain.tiles) {
      tiles.push({ ...tile, col: tile.col + origin.col, row: tile.row + origin.row })
    }
  }
  for (const cell of patchCells) tiles.push({ col: cell.col, row: cell.row, terrain: 'meadow' })
  tiles.sort((a, b) => a.row - b.row || a.col - b.col)
  const byKey = new Map(tiles.map((tile) => [keyOf(tile), tile.terrain]))
  const terrain: TerrainMap = {
    tiles,
    terrainAt: (col, row) =>
      inFrame(GLOBAL_FRAME, col, row) ? byKey.get(localKey(GLOBAL_FRAME, col, row)) : undefined,
  }

  const cells = [...inside].sort((a, b) => a - b).map(coordOf)
  const shape: MapShape = { seed: options.seed, frame: GLOBAL_FRAME, inside, cells }
  const covers = buildCovers(terrain, options.seed)
  return {
    shape,
    terrain,
    tiles: buildTileMap(GLOBAL_FRAME, terrain, covers),
    props: buildMapProps(terrain, options.seed, covers),
    owned,
    patchCells,
  }
}
