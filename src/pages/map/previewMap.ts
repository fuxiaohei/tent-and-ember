/**
 * map 展示页专用的预计算地图：2×2 四块 base + 相邻边补丁，只 owned 的块生效。
 * 纯预览代码，不进游戏世界 / 存档；主岛（块 0）用原 seed 原帧生成，逐格与默认图一致。
 * 补丁把两块地之间的缝隙填成一整条地峡（测地距离和贴最优 + 边距，再闭运算抹凹口），只填空地。
 */
import { TERRAIN_PROFILES, type TerrainKind } from '@src/game/core/balance'
import {
  inFrame,
  localKey,
  decodeLocalKey,
  neighborCoord,
  tileAtFramePoint,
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
import type { RoadLink } from '@src/game/core/hex/roads'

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
  /** 第二块地（base + 补丁）的边界：相邻边界格连一圈泥痕当描边，看它是怎么圈的 */
  readonly border: readonly RoadLink[]
  /** 新格的浮现顺序：从接缝（贴着第一块地的格）往外一浪一浪，解锁动画按它一片片给 */
  readonly newCells: readonly TileCoord[]
  /** 逐格显形：世界点 → 显形序（-1 = 常显的旧图），交给场景做淡入 */
  readonly revealOf: (x: number, z: number) => number
  /** 第二块地的格心：解锁动画的镜头目标 */
  readonly center: TileCoord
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

/**
 * 连接补丁：只填两块地之间的那条缝隙 —— 空地格到两块地的测地距离和
 * 不超过最优值 + `PATCH_SPAN` 的要，但只留与最优通道连通的部分（不碰走廊外的海）；
 * 闭运算只在走廊内补贴岸凹口。只填空地，不覆盖任何 base。
 */
const PATCH_SPAN = 10
const CLOSE_SPAN = 12

function connect(a: ReadonlySet<number>, b: ReadonlySet<number>, allBase: ReadonlySet<number>): Set<number> {
  /** 从一块地的岸线向空地 BFS：到这块地的测地距离（步数） */
  const distanceFrom = (base: ReadonlySet<number>): Map<number, number> => {
    const dist = new Map<number, number>()
    const queue: number[] = []
    for (const key of base) {
      const coord = coordOf(key)
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
        const nearKey = keyOf(near)
        if (allBase.has(nearKey) || dist.has(nearKey)) continue
        dist.set(nearKey, 1)
        queue.push(nearKey)
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const key = queue[head]!
      const step = dist.get(key)!
      const coord = coordOf(key)
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
        const nearKey = keyOf(near)
        if (allBase.has(nearKey) || dist.has(nearKey)) continue
        dist.set(nearKey, step + 1)
        queue.push(nearKey)
      }
    }
    return dist
  }
  const distA = distanceFrom(a)
  const distB = distanceFrom(b)
  let best = Number.POSITIVE_INFINITY
  for (const [key, da] of distA) {
    const db = distB.get(key)
    if (db !== undefined) best = Math.min(best, da + db)
  }
  const patch = new Set<number>()
  if (!Number.isFinite(best)) return patch
  const sum = new Map<number, number>()
  for (const [key, da] of distA) {
    const db = distB.get(key)
    if (db === undefined) continue
    const total = da + db
    sum.set(key, total)
    if (total <= best + PATCH_SPAN) patch.add(key)
  }
  // 只留与最优通道连通的部分：海峡对岸、沙洲背后的散点不要
  const core = [...patch].filter((key) => sum.get(key) === best)
  const keep = new Set<number>(core)
  const queue = [...core]
  while (queue.length > 0) {
    const key = queue.pop()!
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
      const nearKey = keyOf(near)
      if (!patch.has(nearKey) || keep.has(nearKey)) continue
      keep.add(nearKey)
      queue.push(nearKey)
    }
  }
  for (const key of [...patch]) if (!keep.has(key)) patch.delete(key)
  // 闭运算：只在走廊内补贴岸 / 贴补丁的凹口，缝隙才连得干净；走廊外一格不动
  for (let round = 0; round < 2; round++) {
    const filler: number[] = []
    for (const [key, total] of sum) {
      if (patch.has(key) || total > best + CLOSE_SPAN) continue
      const coord = coordOf(key)
      let near = 0
      for (let edge = 0; edge < 6; edge++) {
        const around = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(GLOBAL_FRAME, around.col, around.row)) continue
        const aroundKey = keyOf(around)
        if (patch.has(aroundKey) || allBase.has(aroundKey)) near++
      }
      if (near >= 4) filler.push(key)
    }
    if (filler.length === 0) break
    for (const key of filler) patch.add(key)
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
  // 补丁按开关算形状；只有解锁了才真的渲染进去 —— 描边始终按「base + 补丁」的完整形状画
  const patchCells =
    options.patch ? [...connect(bases[0]!, bases[second]!, allBase)].map(coordOf) : []
  const activePatch = options.unlocked ? patchCells : []

  // 新格的浮现顺序：从贴着第一块地的边缘往里蔓延 —— 开新地图的感觉
  const growKeys = new Set<number>(bases[second]!)
  for (const cell of patchCells) growKeys.add(keyOf(cell))
  const seam: number[] = []
  for (const key of growKeys) {
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      const nearKey = inFrame(GLOBAL_FRAME, near.col, near.row) ? keyOf(near) : -1
      if (bases[0]!.has(nearKey)) {
        seam.push(key)
        break
      }
    }
  }
  const seen = new Set<number>(seam)
  const grow: number[] = [...seam]
  const newCells: TileCoord[] = []
  while (grow.length > 0) {
    const key = grow.shift()!
    newCells.push(coordOf(key))
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
      const nearKey = keyOf(near)
      if (!growKeys.has(nearKey) || seen.has(nearKey)) continue
      seen.add(nearKey)
      grow.push(nearKey)
    }
  }
  if (newCells.length === 0) newCells.push(...[...growKeys].map(coordOf))
  // 没解锁一格不给；解锁后全量 —— 逐格显形的动画走 `previewSlice`，不在这儿切
  const shown = options.unlocked ? growKeys : new Set<number>()

  const inside = new Set<number>()
  for (const key of bases[0]!) inside.add(key)
  for (const key of shown) inside.add(key)

  // 每块用自己的 seed 在本地帧生成地形再平移合并：主岛与默认图逐格一致；新格只画长出来的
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
      const key = keyOf({ col: tile.col + origin.col, row: tile.row + origin.row })
      if (id !== 0 && !shown.has(key)) continue
      tiles.push({ ...tile, col: tile.col + origin.col, row: tile.row + origin.row })
    }
  }
  for (const cell of activePatch) {
    const key = keyOf(cell)
    if (shown.has(key)) tiles.push({ col: cell.col, row: cell.row, terrain: 'meadow' })
  }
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
  // 第二块地（base + 补丁）的边界描边：有邻格在圈外的格算边界格，相邻的连成一圈
  const secondKeys = new Set<number>(bases[second]!)
  for (const cell of patchCells) secondKeys.add(keyOf(cell))
  const isEdgeCell = (key: number): boolean => {
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      const nearKey = inFrame(GLOBAL_FRAME, near.col, near.row) ? keyOf(near) : -1
      if (!secondKeys.has(nearKey)) return true
    }
    return false
  }
  const border: RoadLink[] = []
  for (const key of secondKeys) {
    if (!isEdgeCell(key)) continue
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
      const nearKey = keyOf(near)
      if (nearKey <= key || !secondKeys.has(nearKey) || !isEdgeCell(nearKey)) continue
      border.push({ from: coord, to: near })
    }
  }
  // 显形序：新格按蔓延顺序归一到 0..1，其余（旧图）-1 常显
  const orderOfKey = new Map<number, number>()
  newCells.forEach((cell, index) => orderOfKey.set(keyOf(cell), (index + 1) / newCells.length))
  const revealOf = (x: number, z: number): number => {
    const coord = tileAtFramePoint(GLOBAL_FRAME, x, z)
    if (coord === null) return -1
    return orderOfKey.get(keyOf(coord)) ?? -1
  }
  return {
    shape,
    terrain,
    tiles: buildTileMap(GLOBAL_FRAME, terrain, covers),
    props: buildMapProps(terrain, options.seed, covers),
    owned,
    patchCells,
    border,
    newCells,
    revealOf,
    center: {
      col: ORIGINS[second]!.col + Math.floor(GRID_FRAME.cols / 2),
      row: ORIGINS[second]!.row + Math.floor(GRID_FRAME.rows / 2),
    },
  }
}
