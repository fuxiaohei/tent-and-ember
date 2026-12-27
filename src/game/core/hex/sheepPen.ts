/**
 * 羊圈选址：指定区域（一个扩大环）里一片 4–6 格连通的草地，一边贴着这片区域的树林，
 * 其余边立围栏。纯数据：格子、边与羊的种子；同一张图永远同一处，
 * 找不到贴着树林的草地就不立圈（`relaxed` 放宽到不要求贴树林）。
 */
import {
  decodeLocalKey,
  inFrame,
  localKey,
  neighborCoord,
  tileCenter,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { MAX_FRAME } from '@src/game/core/hex/expand'
import { mixSeed, mulberry32, shuffle } from '@src/game/core/random'
import { isForestElement, type TileInfo, type TileMap } from '@src/game/core/hex/tiles'
import type { Terrain } from '@src/game/core/hex/terrain'

/** 围栏 / 树墙所在的边：本格 + 第几条边（0 = 东，顺时针到东北） */
export interface SheepPenEdge {
  readonly coord: TileCoord
  readonly edge: number
}

/** 一只羊：毛色与游走都用这个种子；`cell` 是开局站的那一格 */
export interface SheepPenSheep {
  readonly seed: number
  readonly cell: TileCoord
}

export interface SheepPen {
  /** 圈里的格子（4–6） */
  readonly cells: readonly TileCoord[]
  /** 镜头看圈时对准的那一格 */
  readonly center: TileCoord
  /** 要立围栏的边：不挨着树的那一侧 */
  readonly fenceEdges: readonly SheepPenEdge[]
  /** 背靠树林的边：不立围栏 */
  readonly treeEdges: readonly SheepPenEdge[]
  /** 圈里的羊（5–8） */
  readonly sheep: readonly SheepPenSheep[]
}

const CELL_COUNT_MIN = 4
const CELL_COUNT_MAX = 6
const SHEEP_COUNT_MIN = 5
const SHEEP_COUNT_MAX = 8

const CELL_COUNT_SALT = 0x51ee1
const SHEEP_COUNT_SALT = 0x51ee2
const SHEEP_SEED_SALT = 0x51ee3

const keyOf = (frame: TileFrame, coord: TileCoord): number =>
  localKey(frame, coord.col, coord.row)

/** 一片格子的格心均值 */
function meanCenterOf(cells: readonly TileCoord[]): { x: number; z: number } {
  const sum = cells.reduce(
    (acc, cell) => {
      const at = tileCenter(cell.col, cell.row)
      return { x: acc.x + at.x, z: acc.z + at.z }
    },
    { x: 0, z: 0 },
  )
  return { x: sum.x / cells.length, z: sum.z / cells.length }
}

/** 能放羊的地表：长草的空地，不站树石，也不进水面 */
const PASTURE_TERRAINS: ReadonlySet<Terrain> = new Set(['meadow', 'grass'])

function isPasture(tile: TileInfo): boolean {
  return PASTURE_TERRAINS.has(tile.terrain) && tile.element === undefined
}

/** 贴着树林的边：另一侧是同一区域里长树的格子 */
function isTreeTile(
  tiles: TileMap,
  coord: TileCoord,
  region: ReadonlySet<number>,
  frame: TileFrame,
): boolean {
  const tile = tiles.get(coord)
  return (
    tile !== undefined &&
    tile.inside &&
    region.has(keyOf(frame, coord)) &&
    isForestElement(tile.element)
  )
}

/**
 * 从起点长出一片 n 格：每次只往已经贴着的空格里加，优先加贴得最多的那一格，
 * 这样圈是实心的、不拖出细长尾巴。长不满 n 格交回 null。
 */
function grow(
  start: number,
  count: number,
  pasture: ReadonlySet<number>,
  frame: TileFrame,
): number[] | null {
  const cells = [start]
  const inSet = new Set(cells)
  while (cells.length < count) {
    const frontier = new Map<number, number>()
    for (const key of cells) {
      const { col, row } = decodeLocalKey(frame, key)
      for (let edge = 0; edge < 6; edge++) {
        const near = neighborCoord(col, row, edge)
        if (!inFrame(frame, near.col, near.row)) continue
        const nearKey = localKey(frame, near.col, near.row)
        if (!pasture.has(nearKey) || inSet.has(nearKey)) continue
        frontier.set(nearKey, (frontier.get(nearKey) ?? 0) + 1)
      }
    }
    let pick = -1
    let most = -1
    for (const [key, shared] of frontier) {
      if (shared > most) {
        most = shared
        pick = key
      }
    }
    if (pick < 0) return null
    cells.push(pick)
    inSet.add(pick)
  }
  return cells
}

/** 这片圈外侧的各条边：数出围栏边、树墙边，顺手记一条贴树的边 */
function boundaryOf(
  cells: readonly number[],
  tiles: TileMap,
  region: ReadonlySet<number>,
  frame: TileFrame,
): {
  readonly fence: SheepPenEdge[]
  readonly trees: SheepPenEdge[]
  readonly internal: number
  readonly dense: number
} {
  const inSet = new Set(cells)
  const fence: SheepPenEdge[] = []
  const trees: SheepPenEdge[] = []
  let internal = 0
  let dense = 0
  for (const key of cells) {
    const coord = decodeLocalKey(frame, key)
    for (let edge = 0; edge < 6; edge++) {
      const near = neighborCoord(coord.col, coord.row, edge)
      if (inFrame(frame, near.col, near.row) && inSet.has(keyOf(frame, near))) {
        internal++
        continue
      }
      if (inFrame(frame, near.col, near.row) && isTreeTile(tiles, near, region, frame)) {
        trees.push({ coord, edge })
        if (tiles.get(near)?.element === 'dense-forest') dense++
      } else {
        fence.push({ coord, edge })
      }
    }
  }
  return { fence, trees, internal, dense }
}

/** 没有先占的格 */
const NO_TAKEN: ReadonlySet<number> = new Set()

/**
 * 指定区域里找一片贴树林的草地：圈要实心、树在一侧、其余边能围栏，尽量靠近这片区域中间。
 * `relaxed` = 不要求贴树林（树边可以一条都没有），只求圈立得起来；`taken` = 被别的圈占掉的格，不参与选址。
 */
export function buildSheepPen(
  seed: number,
  tiles: TileMap,
  region: ReadonlySet<number>,
  frame: TileFrame = MAX_FRAME,
  relaxed = false,
  taken: ReadonlySet<number> = NO_TAKEN,
): SheepPen | null {
  /** 这片区域里站得住羊的格子；顺手算这片区域的中心，选址时偏向它 */
  const pasture = new Set<number>()
  let sumX = 0
  let sumZ = 0
  let islandCells = 0
  for (let row = 0; row < frame.rows; row++) {
    for (let col = 0; col < frame.cols; col++) {
      const coord = { col, row }
      const tile = tiles.get(coord)
      if (tile === undefined || !tile.inside) continue
      const key = keyOf(frame, coord)
      if (!region.has(key)) continue
      islandCells++
      const center = tileCenter(col, row)
      sumX += center.x
      sumZ += center.z
      if (isPasture(tile) && !taken.has(key)) pasture.add(key)
    }
  }
  if (islandCells === 0 || pasture.size === 0) return null
  const mean = { x: sumX / islandCells, z: sumZ / islandCells }

  const preferred = CELL_COUNT_MIN + Math.floor(
    mulberry32(mixSeed(seed, CELL_COUNT_SALT))() *
      (CELL_COUNT_MAX - CELL_COUNT_MIN + 1),
  )
  const counts = [preferred, CELL_COUNT_MIN, CELL_COUNT_MAX, 5].filter(
    (count, index, list) => list.indexOf(count) === index,
  )

  let best: {
    cells: readonly number[]
    score: number
    boundary: ReturnType<typeof boundaryOf>
  } | null = null
  for (const count of counts) {
    for (const startKey of pasture) {
      const cells = grow(startKey, count, pasture, frame)
      if (cells === null) continue
      const boundary = boundaryOf(cells, tiles, region, frame)
      if ((!relaxed && boundary.trees.length < 2) || boundary.fence.length < 3) continue
      const center = meanCenterOf(cells.map((key) => decodeLocalKey(frame, key)))
      const distance = Math.hypot(center.x - mean.x, center.z - mean.z)
      const trees = boundary.trees.length
      const score =
        boundary.internal * 4 +
        Math.min(trees, 6) * 9 +
        boundary.dense * 3 +
        (trees <= 5 ? 4 : 0) -
        Math.max(0, trees - 8) * 8 -
        distance * 1.2
      if (best === null || score > best.score) {
        best = { cells, score, boundary }
      }
    }
    if (best !== null) break
  }
  if (best === null) return null

  const cells = best.cells
    .map((key) => decodeLocalKey(frame, key))
    .sort((a, b) => a.row - b.row || a.col - b.col)
  const boundary = best.boundary
  const sheepRandom = mulberry32(mixSeed(seed, SHEEP_COUNT_SALT))
  const sheepCount =
    SHEEP_COUNT_MIN + Math.floor(sheepRandom() * (SHEEP_COUNT_MAX - SHEEP_COUNT_MIN + 1))
  const starts = shuffle(cells, sheepRandom)
  const sheep = Array.from({ length: sheepCount }, (_, index) => ({
    seed: mixSeed(seed, SHEEP_SEED_SALT, index),
    cell: starts[index % starts.length]!,
  }))
  const penMean = cells.reduce(
    (acc, cell) => {
      const at = tileCenter(cell.col, cell.row)
      return { x: acc.x + at.x / cells.length, z: acc.z + at.z / cells.length }
    },
    { x: 0, z: 0 },
  )
  const center = cells.reduce(
    (nearest, cell) => {
      const at = tileCenter(cell.col, cell.row)
      const here = (at.x - penMean.x) ** 2 + (at.z - penMean.z) ** 2
      return here < nearest.how ? { how: here, cell } : nearest
    },
    { how: Number.POSITIVE_INFINITY, cell: cells[0]! },
  ).cell

  return {
    cells,
    center,
    fenceEdges: boundary.fence,
    treeEdges: boundary.trees,
    sheep,
  }
}
