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
  tileAt,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import type { TerrainMap, TerrainTile } from '@src/game/core/hex/terrain'
import { buildTileMap, type TileMap } from '@src/game/core/hex/tiles'
import { buildCovers, buildTrees, type TreeCover, type TreePlacement } from '@src/game/core/hex/trees'
import { buildRocks } from '@src/game/core/hex/rocks'
import type { MapProps } from '@src/game/core/hex/props'
import { buildDeposits, type DepositPlacement } from '@src/game/core/hex/deposits'
import type { GroundElement } from '@src/game/core/hex/tiles'
import { buildFish, type FishStock } from '@src/game/core/hex/fish'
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

/** 四块 base（全局坐标键集合）；块 0 用原 seed，与默认单块图逐格一致 */
function parcelBases(shapes: readonly MapShape[]): readonly ReadonlySet<number>[] {
  return shapes.map((local, index) => {
    const origin = ORIGINS[index]!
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
 * 闭运算只在走廊内补贴岸凹口。`land` = 已有陆地（全部 base + 已生效补丁）：BFS 不穿、永不填充。
 */
const PATCH_SPAN = 5
const CLOSE_SPAN = 7

function connect(a: ReadonlySet<number>, b: ReadonlySet<number>, land: ReadonlySet<number>): Set<number> {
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
        if (land.has(nearKey) || dist.has(nearKey)) continue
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
        if (land.has(nearKey) || dist.has(nearKey)) continue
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
        if (patch.has(aroundKey) || land.has(aroundKey)) near++
      }
      if (near >= 4) filler.push(key)
    }
    if (filler.length === 0) break
    for (const key of filler) patch.add(key)
  }
  return patch
}

/**
 * 从主岛到新块找一条最短的连接路，只清路径上的补丁格：
 * 地形压成 meadow、树 / 石从 props 里去掉。补丁其余地形照旧，不整片铲平。
 */
function clearPatchCorridor(
  bases: readonly ReadonlySet<number>[],
  order: readonly number[],
  owned: readonly number[],
  inside: ReadonlySet<number>,
  patchKeys: ReadonlySet<number>,
): Set<number> {
  if (owned.length < 2) return new Set()
  const starts = bases[order[0]]!
  const goals = new Set<number>()
  for (const id of owned.slice(1)) for (const key of bases[id]!) goals.add(key)

  const parents = new Map<number, number | null>()
  const queue: number[] = []
  for (const key of starts) {
    if (!inside.has(key)) continue
    parents.set(key, null)
    queue.push(key)
  }
  let hit: number | null = null
  for (let head = 0; head < queue.length && hit === null; head++) {
    const key = queue[head]!
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
      const nearKey = keyOf(near)
      if (!inside.has(nearKey) || parents.has(nearKey)) continue
      parents.set(nearKey, key)
      if (goals.has(nearKey)) {
        hit = nearKey
        break
      }
      queue.push(nearKey)
    }
  }
  if (hit === null) return new Set(patchKeys)

  const clear = new Set<number>()
  let current: number | null = hit
  while (current !== null) {
    if (patchKeys.has(current)) clear.add(current)
    current = parents.get(current) ?? null
  }
  return clear
}

/** 组装展示地图：owned 块的 base + 生效补丁 → 全局 shape / terrain / tiles / props */
export function buildPreviewMap(options: PreviewMapOptions): PreviewMap {
  // 四块的形只算一遍：base 键集与地形生成都吃它
  const shapes = ORIGINS.map((_, index) => shapeMap(GRID_FRAME, options.seed + index))
  const bases = parcelBases(shapes)
  const allBase = new Set<number>()
  for (const base of bases) for (const key of base) allBase.add(key)
  // 解锁顺序绕圈：cw 0→1→2→3，ccw 0→3→2→1
  const order = options.direction === 'cw' ? [0, 1, 2, 3] : [0, 3, 2, 1]
  const count = Math.min(Math.max(Math.round(options.unlockedCount), 1), order.length)
  // 每步补丁按开关预计算：接「链上家」（上一块地 + 它的补丁）之间那条缝隙 ——
  // 顺 / 逆时针一路接过去；最后一块再补「封环」一条接回第一块，四块接成一圈
  const patchSteps: Set<number>[] = []
  const landBefore: Set<number>[] = []
  const land = new Set<number>(bases[order[0]]!)
  const forbidden = new Set<number>(allBase)
  for (let step = 1; step < order.length; step++) {
    landBefore.push(new Set(land))
    const prev = new Set<number>(bases[order[step - 1]]!)
    for (const key of patchSteps[step - 2] ?? []) prev.add(key)
    const patch = new Set<number>()
    if (options.patch) {
      for (const key of connect(prev, bases[order[step]]!, forbidden)) patch.add(key)
      if (step === order.length - 1) {
        // 封环那条避开第一条：把第一条临时算进「已有陆地」再量
        const skip = new Set(forbidden)
        for (const key of patch) skip.add(key)
        for (const key of connect(bases[order[0]]!, bases[order[step]]!, skip)) patch.add(key)
      }
    }
    patchSteps.push(patch)
    for (const key of patch) {
      land.add(key)
      forbidden.add(key)
    }
    for (const key of bases[order[step]]!) land.add(key)
  }
  const owned = order.slice(0, count)
  const activePatch = patchSteps.slice(0, count - 1)
  const patchByOwner = new Map<number, Set<number>>()
  const patchKeys = new Set<number>()
  activePatch.forEach((patch, step) => {
    const owner = order[step + 1]!
    let set = patchByOwner.get(owner)
    if (set === undefined) {
      set = new Set()
      patchByOwner.set(owner, set)
    }
    for (const key of patch) {
      set.add(key)
      patchKeys.add(key)
    }
  })
  // 焦点步 = 本次解锁的新块；还没解锁先预览第一步（描边照画，看它是怎么圈的）
  const stage = Math.min(Math.max(count - 1, 1), order.length - 1)
  const focusKeys = new Set<number>(bases[order[stage]]!)
  for (const key of patchSteps[stage - 1]!) focusKeys.add(key)

  // 新格的浮现顺序：从贴着已拥有陆地的边缘往里蔓延 —— 开新地图的感觉
  const seam: number[] = []
  for (const key of focusKeys) {
    const coord = coordOf(key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      const nearKey = inFrame(GLOBAL_FRAME, near.col, near.row) ? keyOf(near) : -1
      if (landBefore[stage - 1]!.has(nearKey)) {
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
      if (!focusKeys.has(nearKey) || seen.has(nearKey)) continue
      seen.add(nearKey)
      grow.push(nearKey)
    }
  }
  if (newCells.length === 0) newCells.push(...[...focusKeys].map(coordOf))

  const inside = new Set<number>(bases[order[0]]!)
  for (const id of owned) for (const key of bases[id]!) inside.add(key)
  for (const patch of activePatch) for (const key of patch) inside.add(key)

  // 主岛仍在 32×40 本地帧生成再平移：黄金值 / 旧档逐格不变。
  // 新块把「base + 自己那条补丁」合成一块再跑地形，湖 / 石 / 林会真的长进补丁；
  // 主岛不参与补丁合成。
  const regions: { tiles: TerrainTile[]; seed: number }[] = []
  for (const id of owned) {
    if (id === order[0]) {
      const origin = ORIGINS[id]!
      const localTerrain = buildTerrain(
        GRID_FRAME,
        shapes[id]!.inside,
        options.seed + id,
        TERRAIN_PROFILES[options.terrain],
      )
      const region: TerrainTile[] = []
      for (const tile of localTerrain.tiles) {
        region.push({ ...tile, col: tile.col + origin.col, row: tile.row + origin.row })
      }
      regions.push({ tiles: region, seed: options.seed + id })
      continue
    }
    const compose = new Set<number>(bases[id]!)
    for (const key of patchByOwner.get(id) ?? []) compose.add(key)
    const composed = buildTerrain(
      GLOBAL_FRAME,
      compose,
      options.seed + id,
      TERRAIN_PROFILES[options.terrain],
    )
    regions.push({ tiles: composed.tiles.slice(), seed: options.seed + id })
  }

  const clearKeys = options.clearPath === false
    ? new Set<number>()
    : clearPatchCorridor(bases, order, owned, inside, patchKeys)
  const tilesByKey = new Map<number, TerrainTile>()
  for (const region of regions) {
    for (const tile of region.tiles) {
      const key = keyOf(tile)
      tilesByKey.set(key, clearKeys.has(key) ? { ...tile, terrain: 'meadow' } : tile)
    }
  }
  const tiles = [...tilesByKey.values()].sort((a, b) => a.row - b.row || a.col - b.col)
  const byKey = new Map(tiles.map((tile) => [keyOf(tile), tile.terrain]))
  const terrain: TerrainMap = {
    tiles,
    terrainAt: (col, row) =>
      inFrame(GLOBAL_FRAME, col, row) ? byKey.get(localKey(GLOBAL_FRAME, col, row)) : undefined,
  }

  const cells = [...inside].sort((a, b) => a - b).map(coordOf)
  const shape: MapShape = { seed: options.seed, frame: GLOBAL_FRAME, inside, cells }
  const covers = new Map<string, TreeCover>()
  const regionCoverSets: { terrain: TerrainMap; covers: Map<string, TreeCover>; seed: number }[] = []
  for (const region of regions) {
    const regionTerrain: TerrainMap = { tiles: region.tiles, terrainAt: terrain.terrainAt }
    const regionCovers = buildCovers(regionTerrain, region.seed)
    for (const key of clearKeys) {
      const cell = coordOf(key)
      regionCovers.delete(`${cell.col},${cell.row}`)
    }
    for (const [key, cover] of regionCovers) covers.set(key, cover)
    regionCoverSets.push({ terrain: regionTerrain, covers: regionCovers, seed: region.seed })
  }
  // 矿点只铺在第二块及以后的新地：主岛连生成入口都不进；补丁走廊留空
  const depositForbidden = new Set<number>(patchKeys)
  for (const key of clearKeys) depositForbidden.add(key)
  const deposits: DepositPlacement[] = []
  regions.forEach((region, index) => {
    if (index === 0) return
    const land = new Set(region.tiles.map((tile) => keyOf(tile)))
    deposits.push(
      ...buildDeposits({
        frame: GLOBAL_FRAME,
        terrain,
        covers,
        land,
        forbidden: depositForbidden,
        seed: region.seed,
      }),
    )
  })
  const depositKeys = new Set(deposits.map((deposit) => `${deposit.col},${deposit.row}`))
  for (const deposit of deposits) {
    covers.delete(`${deposit.col},${deposit.row}`)
    for (const region of regionCoverSets) region.covers.delete(`${deposit.col},${deposit.row}`)
  }

  const trees: TreePlacement[] = []
  for (const region of regionCoverSets) {
    trees.push(...buildTrees(region.terrain, region.seed, region.covers))
  }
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
  // 显形序：焦点新格按蔓延顺序归一到 0..1，其余（旧图）-1 常显。
  // 贴岸的顶点会落进图外的格（甚至出帧）：改按六邻里最早的新格算，
  // 否则海岸线那一圈三角形跟着图外的 -1 常显，动画没长就先画出最外一圈
  const orderOfKey = new Map<number, number>()
  newCells.forEach((cell, index) => orderOfKey.set(keyOf(cell), (index + 1) / newCells.length))
  const revealOf = (x: number, z: number): number => {
    const coord = tileAt(x, z)
    const key = inFrame(GLOBAL_FRAME, coord.col, coord.row) ? keyOf(coord) : -1
    const order = orderOfKey.get(key)
    if (order !== undefined) return order
    if (key >= 0 && byKey.has(key)) return -1 // 旧图的格：常显
    let best = Number.POSITIVE_INFINITY
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(GLOBAL_FRAME, near.col, near.row)) continue
      const nearKey = keyOf(near)
      const nearOrder = orderOfKey.get(nearKey)
      if (nearOrder !== undefined) best = Math.min(best, nearOrder)
      else if (byKey.has(nearKey)) return -1 // 六邻里有旧图的格：这段边是旧图的岸
    }
    return Number.isFinite(best) ? best : -1
  }
  const depositElements = new Map<string, GroundElement>()
  for (const deposit of deposits) {
    depositElements.set(`${deposit.col},${deposit.row}`, deposit.kind)
  }
  return {
    shape,
    terrain,
    tiles: buildTileMap(GLOBAL_FRAME, terrain, covers, depositElements),
    props: {
      trees,
      rocks: buildRocks(terrain, options.seed).filter(
        (rock) => !depositKeys.has(`${rock.col},${rock.row}`),
      ),
      deposits,
    },
    fish: buildFish(terrain, options.seed),
    owned,
    patchCells: activePatch.flatMap((patch) => [...patch].map(coordOf)),
    border,
    newCells,
    revealOf,
    center: {
      col: ORIGINS[order[stage]]!.col + Math.floor(GRID_FRAME.cols / 2),
      row: ORIGINS[order[stage]]!.row + Math.floor(GRID_FRAME.rows / 2),
    },
  }
}
