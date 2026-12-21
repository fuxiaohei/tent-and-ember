/**
 * 2×2 分块土地：四块 base 与相邻边补丁的预计算，买地只开开关、不重算。
 * 纯数据计算（形状 / 走廊 / 显形序 / 土地合成），不依赖 three / DOM；
 * 游戏世界与 map 展示页共用这一份，样例在 `pages/map/previewMap.ts`。
 */
import { TERRAIN_PROFILES, MEADOW_PROFILES, type TerrainKind } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE, globalFrameOf, mapFrameOf, type MapSize } from '@src/game/core/hex/mapSize'
import {
  inFrame,
  localKey,
  decodeLocalKey,
  neighborCoord,
  tileAt,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import type { TerrainMap, TerrainTile } from '@src/game/core/hex/terrain'
import type { MapProps } from '@src/game/core/hex/props'
import { buildTileMap, type TileMap } from '@src/game/core/hex/tiles'
import { buildCovers, buildTrees, type TreeCover, type TreePlacement } from '@src/game/core/hex/trees'
import { buildRocks } from '@src/game/core/hex/rocks'
import { buildDeposits } from '@src/game/core/hex/deposits'
import type { GroundElement } from '@src/game/core/hex/tiles'
import { buildFish, type FishStock } from '@src/game/core/hex/fish'

/** 默认尺寸（small）的 2×2 总图帧 */
export const GLOBAL_FRAME: TileFrame = globalFrameOf(DEFAULT_MAP_SIZE)

/** 总图 2×2 四块原点：左上 / 右上 / 右下 / 左下 */
function originsOf(gridFrame: TileFrame): readonly TileCoord[] {
  return [
    { col: 0, row: 0 },
    { col: gridFrame.cols, row: 0 },
    { col: gridFrame.cols, row: gridFrame.rows },
    { col: 0, row: gridFrame.rows },
  ]
}

/** 四块按顺 / 逆时针解锁；第二块 = cw 右上、ccw 左下 */
export type ExpansionDirection = 'cw' | 'ccw'

/** 解锁环：cw 0→1→2→3，ccw 0→3→2→1 */
export function expansionOrder(direction: ExpansionDirection): readonly number[] {
  return direction === 'cw' ? [0, 1, 2, 3] : [0, 3, 2, 1]
}

/** 新档恒顺时针（0→1→2→3）；旧档方向已存存档，读档不重摇 */
export function expansionOf(_seed: number): ExpansionDirection {
  return 'cw'
}

const keyOf = (frame: TileFrame, coord: TileCoord): number => localKey(frame, coord.col, coord.row)
const coordOf = (frame: TileFrame, key: number): TileCoord => decodeLocalKey(frame, key)

/**
 * 连接补丁：只填两块地之间的那条缝隙 —— 空地格到两块地的测地距离和
 * 不超过最优值 + `PATCH_SPAN` 的要，但只留与最优通道连通的部分（不碰走廊外的海）；
 * 闭运算只在走廊内补贴岸凹口。`land` = 已有陆地（全部 base + 已生效补丁）：BFS 不穿、永不填充。
 */
const PATCH_SPANS: Readonly<Record<MapSize, { readonly patch: number; readonly close: number }>> = {
  medium: { patch: 5, close: 7 },
  small: { patch: 3, close: 5 },
}

function connect(
  a: ReadonlySet<number>,
  b: ReadonlySet<number>,
  land: ReadonlySet<number>,
  frame: TileFrame,
  spans: { readonly patch: number; readonly close: number },
): Set<number> {
  /** 从一块地的岸线向空地 BFS：到这块地的测地距离（步数） */
  const distanceFrom = (base: ReadonlySet<number>): Map<number, number> => {
    const dist = new Map<number, number>()
    const queue: number[] = []
    for (const key of base) {
      const coord = coordOf(frame, key)
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(frame, near.col, near.row)) continue
        const nearKey = keyOf(frame, near)
        if (land.has(nearKey) || dist.has(nearKey)) continue
        dist.set(nearKey, 1)
        queue.push(nearKey)
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const key = queue[head]!
      const step = dist.get(key)!
      const coord = coordOf(frame, key)
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(frame, near.col, near.row)) continue
        const nearKey = keyOf(frame, near)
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
    if (total <= best + spans.patch) patch.add(key)
  }
  // 只留与最优通道连通的部分：海峡对岸、沙洲背后的散点不要
  const core = [...patch].filter((key) => sum.get(key) === best)
  const keep = new Set<number>(core)
  const queue = [...core]
  while (queue.length > 0) {
    const key = queue.pop()!
    const coord = coordOf(frame, key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(frame, near.col, near.row)) continue
      const nearKey = keyOf(frame, near)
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
      if (patch.has(key) || total > best + spans.close) continue
      const coord = coordOf(frame, key)
      let near = 0
      for (let edge = 0; edge < 6; edge++) {
        const around = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(frame, around.col, around.row)) continue
        const aroundKey = keyOf(frame, around)
        if (patch.has(aroundKey) || land.has(aroundKey)) near++
      }
      if (near >= 4) filler.push(key)
    }
    if (filler.length === 0) break
    for (const key of filler) patch.add(key)
  }
  // 闭运算补的格可能只贴着外侧陆地、与通道本身断开；新块单独合成时这些格是孤岛，
  // 地形连通性校验会把整块湖拦下 —— 只留与通道核心相连的格
  const linked = new Set<number>(core)
  const wave = [...core]
  for (let head = 0; head < wave.length; head++) {
    const coord = coordOf(frame, wave[head]!)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(frame, near.col, near.row)) continue
      const nearKey = keyOf(frame, near)
      if (!patch.has(nearKey) || linked.has(nearKey)) continue
      linked.add(nearKey)
      wave.push(nearKey)
    }
  }
  for (const key of [...patch]) if (!linked.has(key)) patch.delete(key)
  return patch
}

/** 一次预计算的结果：四块 base 与解锁环上每一步的补丁 */
export interface ParcelGeometry {
  readonly seed: number
  readonly direction: ExpansionDirection
  readonly size: MapSize
  /** 2×2 总图帧 */
  readonly frame: TileFrame
  /** 单块底图帧 */
  readonly gridFrame: TileFrame
  /** 解锁环（块号） */
  readonly order: readonly number[]
  /** 四块 base（全局键）：块 0 用原 seed，与单块图逐格一致 */
  readonly bases: readonly ReadonlySet<number>[]
  /** 解锁环第 n 步接上的补丁（末步含封环一条） */
  readonly patchSteps: readonly ReadonlySet<number>[]
}

const GEOMETRY_CACHE = new Map<string, ParcelGeometry>()
/** 缓存上限：超了整表清掉（重算只是毫秒级 BFS），防长会话换图累积 */
const GEOMETRY_CACHE_MAX = 8

/** 四块 base（全局键） */
function buildBases(seed: number, gridFrame: TileFrame, frame: TileFrame): Set<number>[] {
  return originsOf(gridFrame).map((origin, index) => {
    const local = shapeMap(gridFrame, seed + index)
    const set = new Set<number>()
    for (const cell of local.cells) {
      set.add(keyOf(frame, { col: cell.col + origin.col, row: cell.row + origin.row }))
    }
    return set
  })
}

function buildPatchSteps(
  order: readonly number[],
  bases: readonly ReadonlySet<number>[],
  frame: TileFrame,
  spans: { readonly patch: number; readonly close: number },
): Set<number>[] {
  const allBase = new Set<number>()
  for (const base of bases) for (const key of base) allBase.add(key)
  const patchSteps: Set<number>[] = []
  const forbidden = new Set<number>(allBase)
  for (let step = 1; step < order.length; step++) {
    const prev = new Set<number>(bases[order[step - 1]]!)
    for (const key of patchSteps[step - 2] ?? []) prev.add(key)
    const patch = new Set<number>()
    for (const key of connect(prev, bases[order[step]]!, forbidden, frame, spans)) patch.add(key)
    if (step === order.length - 1) {
      // 封环那条避开第一条：把第一条临时算进「已有陆地」再量
      const skip = new Set(forbidden)
      for (const key of patch) skip.add(key)
      for (const key of connect(bases[order[0]]!, bases[order[step]]!, skip, frame, spans)) patch.add(key)
    }
    patchSteps.push(patch)
    for (const key of patch) forbidden.add(key)
  }
  return patchSteps
}

const NEIGHBOR_EDGES = 6

/** 离四块中心的距离平方：越大越靠地图外沿 */
function outerRadius(frame: TileFrame, key: number): number {
  const coord = coordOf(frame, key)
  const centerCol = frame.cols / 2 - 0.5
  const centerRow = frame.rows / 2 - 0.5
  return (coord.col - centerCol) ** 2 + (coord.row - centerRow) ** 2
}

function connected(cells: ReadonlySet<number>, frame: TileFrame): boolean {
  if (cells.size <= 1) return true
  const start = cells.values().next().value!
  const seen = new Set<number>([start])
  const queue = [start]
  for (let head = 0; head < queue.length; head++) {
    const coord = coordOf(frame, queue[head]!)
    for (let edge = 0; edge < NEIGHBOR_EDGES; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(frame, near.col, near.row)) continue
      const key = keyOf(frame, near)
      if (!cells.has(key) || seen.has(key)) continue
      seen.add(key)
      queue.push(key)
    }
  }
  return seen.size === cells.size
}

/** 从外沿收掉 base 到不超过 `maxSize`：保留贴补丁的格与连通性 */
function shrinkBase(
  base: ReadonlySet<number>,
  patchKeys: ReadonlySet<number>,
  maxSize: number,
  frame: TileFrame,
): Set<number> {
  if (base.size <= maxSize) return new Set(base)
  const keep = new Set<number>()
  for (const patchKey of patchKeys) {
    const coord = coordOf(frame, patchKey)
    for (let edge = 0; edge < NEIGHBOR_EDGES; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(frame, near.col, near.row)) continue
      const key = keyOf(frame, near)
      if (base.has(key)) keep.add(key)
    }
  }
  const candidates = [...base]
    .filter((key) => !keep.has(key))
    .sort((a, b) => outerRadius(frame, b) - outerRadius(frame, a) || b - a)
  const current = new Set(base)
  const tryRemove = (maxNeighbors: number): void => {
    let index = 0
    while (current.size > maxSize && index < candidates.length) {
      const batch: number[] = []
      while (index < candidates.length && batch.length < 16 && current.size - batch.length > maxSize) {
        const key = candidates[index++]!
        if (!current.has(key)) continue
        const coord = coordOf(frame, key)
        let neighbors = 0
        for (let edge = 0; edge < NEIGHBOR_EDGES; edge++) {
          const near = neighborCoord(coord.col, coord.row, edge)
          if (inFrame(frame, near.col, near.row) && current.has(keyOf(frame, near))) neighbors++
        }
        if (neighbors > maxNeighbors) continue
        batch.push(key)
      }
      if (batch.length === 0) break
      for (const key of batch) current.delete(key)
      if (connected(current, frame)) continue
      for (const key of batch) current.add(key)
      for (const key of batch) {
        if (current.size <= maxSize) break
        current.delete(key)
        if (!connected(current, frame)) current.add(key)
      }
    }
  }
  tryRemove(4)
  if (current.size > maxSize) tryRemove(NEIGHBOR_EDGES)
  return current
}

/** 从内沿补几格到 `minSize`：只补空地，优先离四块中心近的格 */
function growBase(
  base: ReadonlySet<number>,
  blocked: ReadonlySet<number>,
  minSize: number,
  frame: TileFrame,
): Set<number> {
  if (base.size >= minSize) return new Set(base)
  const current = new Set(base)
  while (current.size < minSize) {
    let best = -1
    let bestRadius = Number.POSITIVE_INFINITY
    for (const key of current) {
      const coord = coordOf(frame, key)
      for (let edge = 0; edge < NEIGHBOR_EDGES; edge++) {
        const near = neighborCoord(coord.col, coord.row, edge)
        if (!inFrame(frame, near.col, near.row)) continue
        const nearKey = keyOf(frame, near)
        if (current.has(nearKey) || blocked.has(nearKey)) continue
        const radius = outerRadius(frame, nearKey)
        if (radius < bestRadius || (radius === bestRadius && nearKey < best)) {
          best = nearKey
          bestRadius = radius
        }
      }
    }
    if (best < 0) break
    current.add(best)
  }
  return current
}

/**
 * 分块几何：四块 base + 链式补丁预计算一遍后缓存，买地只开开关。
 * 补丁逐块接链上家，末块再补一条封环接回块 0，四块接成一圈。
 * 补丁按原始四块算；后三块 base 收到「块 0 面积 − 自己补丁」，使四块总面积差控制在 5% 内。
 */
export function parcelGeometry(
  seed: number,
  direction: ExpansionDirection,
  size: MapSize = DEFAULT_MAP_SIZE,
): ParcelGeometry {
  const cacheKey = `${size}:${seed}:${direction}`
  const hit = GEOMETRY_CACHE.get(cacheKey)
  if (hit !== undefined) return hit
  const order = expansionOrder(direction)
  const frame = globalFrameOf(size)
  const gridFrame = mapFrameOf(size)
  const origins = originsOf(gridFrame)
  const bases = buildBases(seed, gridFrame, frame)
  const patchSteps = buildPatchSteps(order, bases, frame, PATCH_SPANS[size])
  const targetTotal = bases[0]!.size
  const allPatches = new Set<number>()
  for (const patch of patchSteps) for (const key of patch) allPatches.add(key)
  for (let step = 1; step < order.length; step++) {
    const id = order[step]!
    const base = bases[id]!
    const targetBase = targetTotal - patchSteps[step - 1]!.size
    if (base.size > targetBase) {
      bases[id] = shrinkBase(base, allPatches, targetBase, frame)
    } else if (base.size < targetBase) {
      const blocked = new Set<number>(allPatches)
      for (let other = 0; other < origins.length; other++) {
        if (other === id) continue
        for (const key of bases[other]!) blocked.add(key)
      }
      bases[id] = growBase(base, blocked, targetBase, frame)
    }
  }
  const geometry: ParcelGeometry = { seed, direction, size, frame, gridFrame, order, bases, patchSteps }
  if (GEOMETRY_CACHE.size >= GEOMETRY_CACHE_MAX) GEOMETRY_CACHE.clear()
  GEOMETRY_CACHE.set(cacheKey, geometry)
  return geometry
}

/** 解锁环第 n 块（下标从 0 算，0 = 主岛）：base + 它收下的补丁 */
export function unlockCells(geometry: ParcelGeometry, step: number): Set<number> {
  const index = geometry.order[step]!
  const keys = new Set<number>(geometry.bases[index]!)
  for (const key of geometry.patchSteps[step - 1] ?? []) keys.add(key)
  return keys
}

/** 第 n 步之前的陆地：块 0 + 先前各块与它们的补丁 */
function landBefore(geometry: ParcelGeometry, step: number): Set<number> {
  const land = new Set<number>(geometry.bases[geometry.order[0]]!)
  for (let i = 1; i < step; i++) {
    for (const key of geometry.bases[geometry.order[i]]!) land.add(key)
    for (const key of geometry.patchSteps[i - 1] ?? []) land.add(key)
  }
  return land
}

/**
 * 补丁走廊：从块 0 走到新块的最短路（只清路径上的补丁格）。
 * 地形压平走通，湖不断桥；返回该压平的补丁格集合。
 */
export function patchCorridor(geometry: ParcelGeometry, owned: readonly number[]): Set<number> {
  const order = geometry.order
  const steps = Math.max(owned.length - 1, 0)
  const patchKeys = new Set<number>()
  for (let i = 0; i < steps; i++) {
    for (const key of geometry.patchSteps[i] ?? []) patchKeys.add(key)
  }
  if (owned.length < 2) return new Set()
  const inside = new Set<number>(geometry.bases[order[0]]!)
  for (const id of owned) for (const key of geometry.bases[id]!) inside.add(key)
  for (const key of patchKeys) inside.add(key)
  const starts = geometry.bases[order[0]]!
  const goals = new Set<number>()
  for (const id of owned.slice(1)) for (const key of geometry.bases[id]!) goals.add(key)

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
    const coord = coordOf(geometry.frame, key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(geometry.frame, near.col, near.row)) continue
      const nearKey = keyOf(geometry.frame, near)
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

/** 解锁动画的数据：焦点块心（飞镜目标）与逐格显形序 */
/** 已解锁块的全部格（帧内键）：块 0 的 base + 各步收下的 base 与补丁 */
export function parcelCells(
  geometry: ParcelGeometry,
  parcels: readonly number[],
): Set<number> {
  const cells = new Set<number>()
  geometry.order.forEach((id, step) => {
    if (!parcels.includes(id)) return
    for (const key of unlockCells(geometry, step)) cells.add(key)
  })
  return cells
}

/** 已解锁格 → 世界的地图形状 */
export function parcelShape(
  seed: number,
  owned: ReadonlySet<number>,
  size: MapSize = DEFAULT_MAP_SIZE,
): MapShape {
  const frame = globalFrameOf(size)
  return {
    seed,
    frame,
    inside: owned,
    cells: [...owned].sort((a, b) => a - b).map((key) => decodeLocalKey(frame, key)),
  }
}

export interface UnlockReveal {
  readonly center: TileCoord
  /** 焦点新格的浮现顺序：从接缝（贴着已拥有陆地的格）往外一浪一浪 */
  readonly newCells: readonly TileCoord[]
  /** 世界点 → 显形序（-1 = 常显的旧图） */
  readonly revealOf: (x: number, z: number) => number
}

/** 解锁环第 n 块（下标从 0 算）的显形序：新格从接缝往里长，镜头飞 `center` */
export function unlockReveal(geometry: ParcelGeometry, step: number): UnlockReveal {
  const frame = geometry.frame
  const focusKeys = unlockCells(geometry, step)
  const before = landBefore(geometry, step)
  const seam: number[] = []
  for (const key of focusKeys) {
    const coord = coordOf(frame, key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      const nearKey = inFrame(frame, near.col, near.row) ? keyOf(frame, near) : -1
      if (before.has(nearKey)) {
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
    newCells.push(coordOf(frame, key))
    const coord = coordOf(frame, key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(frame, near.col, near.row)) continue
      const nearKey = keyOf(frame, near)
      if (!focusKeys.has(nearKey) || seen.has(nearKey)) continue
      seen.add(nearKey)
      grow.push(nearKey)
    }
  }
  if (newCells.length === 0) newCells.push(...[...focusKeys].map((key) => coordOf(frame, key)))
  // 显形序：焦点新格按蔓延顺序归一到 0..1，其余（旧图）-1 常显。
  // 贴岸的顶点会落进图外的格（甚至出帧）：改按六邻里最早的新格算，
  // 否则海岸线那一圈三角形跟着图外的 -1 常显，动画没长就先画出最外一圈
  const orderOfKey = new Map<number, number>()
  newCells.forEach((cell, index) => orderOfKey.set(keyOf(frame, cell), (index + 1) / newCells.length))
  const known = new Set<number>(focusKeys)
  for (const key of before) known.add(key)
  const revealOf = (x: number, z: number): number => {
    const coord = tileAt(x, z)
    const key = inFrame(frame, coord.col, coord.row) ? keyOf(frame, coord) : -1
    const order = orderOfKey.get(key)
    if (order !== undefined) return order
    if (key >= 0 && known.has(key)) return -1 // 旧图的格：常显
    let best = Number.POSITIVE_INFINITY
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (!inFrame(frame, near.col, near.row)) continue
      const nearKey = keyOf(frame, near)
      const nearOrder = orderOfKey.get(nearKey)
      if (nearOrder !== undefined) best = Math.min(best, nearOrder)
      else if (known.has(nearKey)) return -1 // 六邻里有旧图的格：这段边是旧图的岸
    }
    return Number.isFinite(best) ? best : -1
  }
  const index = geometry.order[step]!
  const origin = originsOf(geometry.gridFrame)[index]!
  return {
    center: {
      col: origin.col + Math.floor(geometry.gridFrame.cols / 2),
      row: origin.row + Math.floor(geometry.gridFrame.rows / 2),
    },
    newCells,
    revealOf,
  }
}

export interface ParcelLandOptions {
  readonly seed: number
  readonly direction: ExpansionDirection
  /** 地图尺寸档，缺省 small */
  readonly size?: MapSize
  /** 已解锁块号（必含 0；按解锁环前缀走） */
  readonly owned: readonly number[]
  readonly terrain: TerrainKind
  /** 解锁时带连接补丁（展示页可关掉看原样） */
  readonly patch?: boolean
  /** 补丁清出可走走廊（展示页可关掉看原样） */
  readonly clearPath?: boolean
}

export interface ParcelLand {
  readonly grid: MapShape
  /** 合成出来的地形（补丁走廊已压平） */
  readonly terrain: TerrainMap
  /** 种子底表：`cleared` 与它对差 */
  readonly tiles: TileMap
  readonly props: MapProps
  readonly fish: ReadonlyMap<string, FishStock>
}

/**
 * 组装已解锁块的土地：owned 块的 base + 生效补丁 → 全局 shape / terrain / tiles / props。
 * 块 0 在单块本地帧合成再平移（黄金值 / 旧档逐格不变）；新块把「base + 自己那条补丁」
 * 合成一块再跑地形，湖 / 石 / 林会真的长进补丁。
 */
export function buildParcelLand(options: ParcelLandOptions): ParcelLand {
  const size = options.size ?? DEFAULT_MAP_SIZE
  const geometry = parcelGeometry(options.seed, options.direction, size)
  const frame = geometry.frame
  const gridFrame = geometry.gridFrame
  const profile = TERRAIN_PROFILES[size][options.terrain]
  const order = geometry.order
  const owned = options.owned.length === 0 ? [order[0]!] : [...options.owned]
  const patchOn = options.patch !== false
  const clearOn = options.clearPath !== false
  const steps = Math.max(owned.length - 1, 0)
  const patchByOwner = new Map<number, Set<number>>()
  const patchKeys = new Set<number>()
  for (let i = 0; i < steps; i++) {
    const owner = order[i + 1]!
    let set = patchByOwner.get(owner)
    if (set === undefined) {
      set = new Set()
      patchByOwner.set(owner, set)
    }
    for (const key of geometry.patchSteps[i] ?? []) {
      set.add(key)
      patchKeys.add(key)
    }
  }
  const clearKeys = clearOn && patchOn ? patchCorridor(geometry, owned) : new Set<number>()

  // 主岛在单块本地帧合成再平移；新块按「base + 补丁」合成
  const regions: { tiles: TerrainTile[]; seed: number; parcel: number }[] = []
  // 牧野 = 解锁序第三块（两环都 position 2）；旧档第三块始终锁着，故已解锁块逐格不变
  const meadowProfile = MEADOW_PROFILES[size]
  const asMeadow = (parcel: number, tiles: readonly TerrainTile[]): TerrainTile[] =>
    tiles.map((tile) =>
      parcel === 3 && (tile.terrain === 'flat' || tile.terrain === 'grass')
        ? { ...tile, terrain: 'meadow' as const }
        : { ...tile },
    )
  for (const id of owned) {
    // 地块序号 = 解锁环位次 + 1（1 = 主岛）；补丁跟着新块
    const parcel = geometry.order.indexOf(id) + 1
    const regionProfile = parcel === 3 ? meadowProfile : profile
    if (id === order[0]) {
      const local = shapeMap(gridFrame, options.seed + id)
      const localTerrain = buildTerrain(
        gridFrame,
        local.inside,
        options.seed + id,
        regionProfile,
      )
      const origin = originsOf(gridFrame)[id]!
      const region: TerrainTile[] = []
      for (const tile of asMeadow(parcel, localTerrain.tiles)) {
        region.push({ ...tile, col: tile.col + origin.col, row: tile.row + origin.row })
      }
      regions.push({ tiles: region, seed: options.seed + id, parcel })
      continue
    }
    const compose = new Set<number>(geometry.bases[id]!)
    if (patchOn) for (const key of patchByOwner.get(id) ?? []) compose.add(key)
    const composed = buildTerrain(frame, compose, options.seed + id, regionProfile)
    regions.push({ tiles: asMeadow(parcel, composed.tiles.slice()), seed: options.seed + id, parcel })
  }

  const tilesByKey = new Map<number, TerrainTile>()
  for (const region of regions) {
    for (const tile of region.tiles) {
      const key = keyOf(frame, tile)
      tilesByKey.set(key, clearKeys.has(key) ? { ...tile, terrain: 'meadow' } : tile)
    }
  }
  const merged = [...tilesByKey.values()].sort((a, b) => a.row - b.row || a.col - b.col)
  const byKey = new Map(merged.map((tile) => [keyOf(frame, tile), tile.terrain]))
  const terrain: TerrainMap = {
    tiles: merged,
    terrainAt: (col, row) =>
      inFrame(frame, col, row) ? byKey.get(localKey(frame, col, row)) : undefined,
  }

  const cells = [...tilesByKey.keys()].sort((a, b) => a - b).map((key) => coordOf(frame, key))
  const inside = new Set<number>(tilesByKey.keys())
  const grid: MapShape = { seed: options.seed, frame, inside, cells }

  const covers = new Map<string, TreeCover>()
  const regionCoverSets: { terrain: TerrainMap; covers: Map<string, TreeCover>; seed: number }[] = []
  for (const region of regions) {
    const regionTerrain: TerrainMap = { tiles: region.tiles, terrainAt: terrain.terrainAt }
    const regionCovers = buildCovers(regionTerrain, region.seed)
    for (const key of clearKeys) {
      const cell = coordOf(frame, key)
      regionCovers.delete(`${cell.col},${cell.row}`)
    }
    for (const [key, cover] of regionCovers) covers.set(key, cover)
    regionCoverSets.push({ terrain: regionTerrain, covers: regionCovers, seed: region.seed })
  }
  // 矿点只铺在第二块及以后的新地：主岛连生成入口都不进；补丁走廊留空
  const depositForbidden = new Set<number>(patchKeys)
  for (const key of clearKeys) depositForbidden.add(key)
  const deposits = regions.flatMap((region, index) =>
    index === 0 || region.parcel === 3
      ? []
      : buildDeposits({
          frame,
          size,
          terrain,
          covers,
          land: new Set(region.tiles.map((tile) => keyOf(frame, tile))),
          forbidden: depositForbidden,
          seed: region.seed,
        }),
  )
  const depositKeys = new Set(deposits.map((deposit) => `${deposit.col},${deposit.row}`))
  for (const deposit of deposits) {
    covers.delete(`${deposit.col},${deposit.row}`)
    for (const region of regionCoverSets) region.covers.delete(`${deposit.col},${deposit.row}`)
  }

  const trees: TreePlacement[] = []
  for (const region of regionCoverSets) {
    trees.push(...buildTrees(region.terrain, region.seed, region.covers))
  }
  const depositElements = new Map<string, GroundElement>()
  for (const deposit of deposits) {
    depositElements.set(`${deposit.col},${deposit.row}`, deposit.kind)
  }
  const parcelOf = new Map<string, number>()
  for (const region of regions) {
    for (const tile of region.tiles) parcelOf.set(`${tile.col},${tile.row}`, region.parcel)
  }
  return {
    grid,
    terrain,
    tiles: buildTileMap(frame, terrain, covers, depositElements, parcelOf),
    props: {
      trees,
      rocks: buildRocks(terrain, options.seed).filter(
        (rock) => !depositKeys.has(`${rock.col},${rock.row}`),
      ),
      deposits,
    },
    fish: buildFish(terrain, options.seed),
  }
}
