/**
 * 地图形状：极坐标半径场 + 多尺度噪声 + top-K，产出一块不规则、连通的地块。
 *
 * 流程：
 * 1. 每格一个形状分 —— 到中心的半径 / 该方向的噪声半径 R(θ)，越小越像地块；
 * 2. 取分数最小的 N 格（目标格数 = 帧面积的 60%–70%，由 seed 抽取）；
 * 3. 形态学清理（去单格尖刺、填单格空洞）；
 * 4. 只保留最大连通块；
 * 5. 数量收口：多了削边缘，少了补相邻格。
 *
 * 同一个 seed 永远同一个集合 —— 纯函数，无 Math.random。
 */
import {
  HEX_SIZE,
  decodeLocalKey,
  inFrame,
  largestComponent,
  localKey,
  neighbors,
  tileCenter,
  type GridBounds,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { hashUnit, valueNoise } from '@src/game/core/random'

/** 缺省种子：打开永远是同一张地图 */
export const DEFAULT_MAP_SEED = 20261113

// —— 形状调参区：改轮廓先动这里 ——

/** 角向噪声对 R(θ) 的相对影响（±） */
const LOBE_AMP = 0.65 // 低频大瓣
const EDGE_AMP = 0.22 // 中频边缘起伏
const RADIAL_WIGGLE_AMP = 0.06 // 逐格径向起伏
const DETAIL_AMP = 0.02

const MIN_RADIUS_SCALE = 0.35
const SUPERELLIPSE_P = 3.5
const MAX_DIST = 0.99
const EDGE_MARGIN_START = 0.86
const EDGE_MARGIN_K = 8

const CLEANUP_PASSES = 4

/** 地块占帧面积的比例区间 */
const AREA_FRACTION: readonly [number, number] = [0.6, 0.7]

const FRACTION_SALT = 0x9e3779b9
const LOBE_SALT = 0x51ed270b
const EDGE_SALT = 0x85ebca6b
const WIGGLE_SALT = 0x27d4eb2f
const DETAIL_SALT = 0xc2b2ae35

interface NoiseField {
  readonly freq: number
  readonly offsetX: number
  readonly offsetY: number
  readonly salt: number
}

/** 角向场喂 cos/sin（天然周期），wiggle/detail 喂格子坐标 */
const NOISE_FIELDS: Record<'lobe' | 'edge' | 'wiggle' | 'detail', NoiseField> = {
  lobe: { freq: 1.7, offsetX: 4.2, offsetY: 9.1, salt: LOBE_SALT },
  edge: { freq: 4.5, offsetX: 7.7, offsetY: 2.9, salt: EDGE_SALT },
  wiggle: { freq: 0.24, offsetX: 2.4, offsetY: 6.8, salt: WIGGLE_SALT },
  detail: { freq: 0.41, offsetX: 11.3, offsetY: 3.1, salt: DETAIL_SALT },
}

function fieldNoise(field: NoiseField, x: number, y: number, seed: number): number {
  return valueNoise(x * field.freq + field.offsetX, y * field.freq + field.offsetY, seed ^ field.salt)
}

/** 地块形状生成的结果 */
export interface MapShape {
  readonly seed: number
  readonly frame: TileFrame
  /** 地块格子的帧内局部键 */
  readonly inside: ReadonlySet<number>
  /** 地块格子（行优先）：画地面 / 取包围盒直接用 */
  readonly cells: readonly TileCoord[]
}

/** 某 seed 的目标地块格数 */
export function tileCountForSeed(seed: number, frame: TileFrame): number {
  const area = frame.cols * frame.rows
  const [min, max] = AREA_FRACTION
  const minCount = Math.round(area * min)
  const maxCount = Math.round(area * max)
  return minCount + Math.floor(hashUnit(seed, FRACTION_SALT) * (maxCount - minCount + 1))
}

interface CellMetric {
  readonly nx: number
  readonly ny: number
  /** 到中心的欧氏半径 */
  readonly r: number
  /** 超椭圆半径（贴边裁剪用，包络边缘 ≥ 1） */
  readonly dist: number
}

function cellMetric(frame: TileFrame, col: number, row: number): CellMetric {
  const nx = (col / (frame.cols - 1)) * 2 - 1
  const ny = (row / (frame.rows - 1)) * 2 - 1
  return {
    nx,
    ny,
    r: Math.hypot(nx, ny),
    dist: Math.pow(
      Math.pow(Math.abs(nx), SUPERELLIPSE_P) + Math.pow(Math.abs(ny), SUPERELLIPSE_P),
      1 / SUPERELLIPSE_P,
    ),
  }
}

/**
 * 形状分：越小越可能成为地块。
 * R(θ) 是角向噪声放大的半径；margin 项把贴边的候选往后推。
 */
function shapeScore(metric: CellMetric, col: number, row: number, seed: number): number {
  const { nx, ny, r, dist } = metric
  const angle = Math.atan2(ny, nx)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)

  const lobe = fieldNoise(NOISE_FIELDS.lobe, cos, sin, seed) - 0.5
  const edge = fieldNoise(NOISE_FIELDS.edge, cos, sin, seed) - 0.5
  const radialWiggle = fieldNoise(NOISE_FIELDS.wiggle, col, row, seed) - 0.5
  const detail = fieldNoise(NOISE_FIELDS.detail, col, row, seed) - 0.5

  const radiusScale = Math.max(
    MIN_RADIUS_SCALE,
    1 + LOBE_AMP * lobe * 2 + EDGE_AMP * edge * 2 + RADIAL_WIGGLE_AMP * radialWiggle * 2,
  )
  const margin = Math.max(0, dist - EDGE_MARGIN_START)

  return r / radiusScale + EDGE_MARGIN_K * margin * margin + DETAIL_AMP * detail
}

function insideNeighborCount(
  inside: ReadonlySet<number>,
  frame: TileFrame,
  col: number,
  row: number,
): number {
  let count = 0
  for (const n of neighbors(col, row)) {
    if (!inFrame(frame, n.col, n.row)) continue
    if (inside.has(localKey(frame, n.col, n.row))) count++
  }
  return count
}

/** 形态学清理：去掉单格尖刺、填掉被地块包围的单格空洞 */
function cleanShape(inside: ReadonlySet<number>, frame: TileFrame): Set<number> {
  let current: Set<number> = new Set(inside)
  for (let pass = 0; pass < CLEANUP_PASSES; pass++) {
    const remove: number[] = []
    const add: number[] = []
    for (let row = 0; row < frame.rows; row++) {
      for (let col = 0; col < frame.cols; col++) {
        const key = localKey(frame, col, row)
        const count = insideNeighborCount(current, frame, col, row)
        if (current.has(key)) {
          if (count <= 1) remove.push(key)
        } else if (count >= 5) {
          add.push(key)
        }
      }
    }
    if (remove.length === 0 && add.length === 0) break
    current = new Set(current)
    for (const key of remove) current.delete(key)
    for (const key of add) current.add(key)
  }
  return current
}

/** 超出上限时，从边缘拿掉几格；不破坏连通性 */
function trimShape(inside: ReadonlySet<number>, frame: TileFrame, max: number): Set<number> {
  if (inside.size <= max) return new Set(inside)
  const current = new Set(inside)
  const byEdge = [...current].sort((a, b) => {
    const { col: aCol, row: aRow } = decodeLocalKey(frame, a)
    const { col: bCol, row: bRow } = decodeLocalKey(frame, b)
    const aNeighbors = insideNeighborCount(current, frame, aCol, aRow)
    const bNeighbors = insideNeighborCount(current, frame, bCol, bRow)
    return aNeighbors - bNeighbors || b - a
  })

  for (const key of byEdge) {
    if (current.size <= max) break
    if (!current.has(key)) continue
    const { col, row } = decodeLocalKey(frame, key)
    // 只削凸出的边缘格，避免把窄地峡或尖刺削出新毛刺
    if (insideNeighborCount(current, frame, col, row) < 3) continue
    current.delete(key)
    if (largestComponent(current, frame).size !== current.size) current.add(key)
  }
  return current
}

/** 低于下限时，优先补与地块相邻、分数最好的格子 */
function growShape(
  inside: ReadonlySet<number>,
  frame: TileFrame,
  candidates: readonly { key: number; score: number }[],
  min: number,
): Set<number> {
  if (inside.size >= min) return new Set(inside)
  const current = new Set(inside)

  const addWhileBelow = (minNeighbors: number): void => {
    for (const candidate of candidates) {
      if (current.size >= min) return
      if (current.has(candidate.key)) continue
      const { col, row } = decodeLocalKey(frame, candidate.key)
      if (insideNeighborCount(current, frame, col, row) < minNeighbors) continue
      current.add(candidate.key)
    }
  }

  addWhileBelow(2)
  addWhileBelow(1)
  return current
}

/** 在帧内生成一块地块 */
export function shapeMap(frame: TileFrame, seed: number = DEFAULT_MAP_SEED): MapShape {
  const target = tileCountForSeed(seed, frame)
  const candidates: { key: number; score: number }[] = []
  for (let row = 0; row < frame.rows; row++) {
    for (let col = 0; col < frame.cols; col++) {
      const metric = cellMetric(frame, col, row)
      // 外圈不打地块：留出帧边缘，地块不会顶到边框
      if (metric.dist > MAX_DIST) continue
      candidates.push({ key: localKey(frame, col, row), score: shapeScore(metric, col, row, seed) })
    }
  }
  candidates.sort((a, b) => a.score - b.score)

  const raw = new Set(
    candidates.slice(0, Math.min(target, candidates.length)).map((candidate) => candidate.key),
  )
  let inside = largestComponent(cleanShape(raw, frame), frame)
  inside = trimShape(inside, frame, target)
  inside = growShape(inside, frame, candidates, target)

  const cells: TileCoord[] = []
  for (let row = 0; row < frame.rows; row++) {
    for (let col = 0; col < frame.cols; col++) {
      if (inside.has(localKey(frame, col, row))) cells.push({ col, row })
    }
  }

  return { seed, frame, inside, cells }
}

/** 地块归属查询：帧外一律 false */
export function insideLookup(shape: MapShape): (col: number, row: number) => boolean {
  const { frame, inside } = shape
  return (col, row) => inFrame(frame, col, row) && inside.has(localKey(frame, col, row))
}

/** 地块整体的世界包围盒（比整帧的包围盒小，取景用它） */
export function shapeBounds(shape: MapShape): GridBounds {
  if (shape.cells.length === 0) return { center: { x: 0, z: 0 }, width: 0, depth: 0 }

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const cell of shape.cells) {
    const center = tileCenter(cell.col, cell.row)
    minX = Math.min(minX, center.x)
    maxX = Math.max(maxX, center.x)
    minZ = Math.min(minZ, center.z)
    maxZ = Math.max(maxZ, center.z)
  }

  return {
    center: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 },
    width: maxX - minX + Math.sqrt(3) * HEX_SIZE,
    depth: maxZ - minZ + 2 * HEX_SIZE,
  }
}
