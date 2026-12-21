/**
 * 羊圈选址：指定地块上一片 4–6 格连通的草地，一边贴着这块地的树林，其余边立围栏。
 * 纯数据：格子、边与羊的种子；同一张图永远同一处，找不到贴着树林的草地就不立圈。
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
import { DEFAULT_MAP_SIZE, globalFrameOf } from '@src/game/core/hex/mapSize'
import { mixSeed, mulberry32, shuffle } from '@src/game/core/random'
import { isForestElement, type TileMap } from '@src/game/core/hex/tiles'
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
  /** 这块地是第几块（1 = 主岛，3 / 4 = 第三、第四块） */
  readonly parcel: number
  /** 圈里的格子（4–6） */
  readonly cells: readonly TileCoord[]
  /** 镜头看圈时对准的那一格 */
  readonly center: TileCoord
  /** 要立围栏的边：不挨着树的那一侧 */
  readonly fenceEdges: readonly SheepPenEdge[]
  /** 背靠树林的边：不立围栏 */
  readonly treeEdges: readonly SheepPenEdge[]
  /** 圈里的羊（3–5） */
  readonly sheep: readonly SheepPenSheep[]
}

const CELL_COUNT_MIN = 4
const CELL_COUNT_MAX = 6
const SHEEP_COUNT_MIN = 6
const SHEEP_COUNT_MAX = 10

const CELL_COUNT_SALT = 0x51ee1
const SHEEP_COUNT_SALT = 0x51ee2
const SHEEP_SEED_SALT = 0x51ee3

const keyOf = (frame: TileFrame, coord: TileCoord): number =>
  localKey(frame, coord.col, coord.row)

/** 能放羊的地表：长草的空地，不站树石，也不进水面 */
const PASTURE_TERRAINS: ReadonlySet<Terrain> = new Set(['meadow', 'grass'])

function isPasture(tiles: TileMap, coord: TileCoord, parcel: number): boolean {
  const tile = tiles.get(coord)
  if (tile === undefined || !tile.inside) return false
  if ((tile.parcel ?? 1) !== parcel) return false
  return PASTURE_TERRAINS.has(tile.terrain) && tile.element === undefined
}

/** 贴着树林的边：另一侧是同一块地里长树的格子 */
function isTreeTile(tiles: TileMap, coord: TileCoord, parcel: number): boolean {
  const tile = tiles.get(coord)
  return (
    tile !== undefined &&
    tile.inside &&
    (tile.parcel ?? 1) === parcel &&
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
  parcel: number,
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
      if (inFrame(frame, near.col, near.row) && isTreeTile(tiles, near, parcel)) {
        trees.push({ coord, edge })
        if (tiles.get(near)?.element === 'dense-forest') dense++
      } else {
        fence.push({ coord, edge })
      }
    }
  }
  return { fence, trees, internal, dense }
}

/** 指定地块里找一片贴树林的草地：圈要实心、树在一侧、其余边能围栏，尽量靠近这块地中间 */
export function buildSheepPen(
  seed: number,
  tiles: TileMap,
  parcel: number,
  frame: TileFrame = globalFrameOf(DEFAULT_MAP_SIZE),
): SheepPen | null {
  /** 这块地里站得住羊的格子；顺手算这块地的中心，选址时偏向它 */
  const pasture = new Set<number>()
  let sumX = 0
  let sumZ = 0
  let islandCells = 0
  for (let row = 0; row < frame.rows; row++) {
    for (let col = 0; col < frame.cols; col++) {
      const coord = { col, row }
      const tile = tiles.get(coord)
      if (tile === undefined || !tile.inside) continue
      if ((tile.parcel ?? 1) !== parcel) continue
      islandCells++
      const center = tileCenter(col, row)
      sumX += center.x
      sumZ += center.z
      if (isPasture(tiles, coord, parcel)) pasture.add(keyOf(frame, coord))
    }
  }
  if (islandCells === 0 || pasture.size === 0) return null
  const mean = { x: sumX / islandCells, z: sumZ / islandCells }

  const preferred = CELL_COUNT_MIN + Math.floor(
    mulberry32(mixSeed(seed, CELL_COUNT_SALT, parcel))() *
      (CELL_COUNT_MAX - CELL_COUNT_MIN + 1),
  )
  const counts = [preferred, CELL_COUNT_MIN, CELL_COUNT_MAX, 5].filter(
    (count, index, list) => list.indexOf(count) === index,
  )

  let best: { cells: readonly number[]; score: number } | null = null
  for (const count of counts) {
    for (const startKey of pasture) {
      const cells = grow(startKey, count, pasture, frame)
      if (cells === null) continue
      const boundary = boundaryOf(cells, tiles, parcel, frame)
      if (boundary.trees.length < 2 || boundary.fence.length < 3) continue
      const center = cells.reduce(
        (acc, key) => {
          const coord = decodeLocalKey(frame, key)
          const at = tileCenter(coord.col, coord.row)
          return { x: acc.x + at.x / cells.length, z: acc.z + at.z / cells.length }
        },
        { x: 0, z: 0 },
      )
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
        best = { cells, score }
      }
    }
    if (best !== null) break
  }
  if (best === null) return null

  const cells = best.cells
    .map((key) => decodeLocalKey(frame, key))
    .sort((a, b) => a.row - b.row || a.col - b.col)
  const boundary = boundaryOf(best.cells, tiles, parcel, frame)
  const sheepRandom = mulberry32(mixSeed(seed, SHEEP_COUNT_SALT, parcel))
  const sheepCount =
    SHEEP_COUNT_MIN + Math.floor(sheepRandom() * (SHEEP_COUNT_MAX - SHEEP_COUNT_MIN + 1))
  const starts = shuffle(cells, sheepRandom)
  const sheep = Array.from({ length: sheepCount }, (_, index) => ({
    seed: mixSeed(seed, SHEEP_SEED_SALT, parcel, index),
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
    parcel,
    cells,
    center,
    fenceEdges: boundary.fence,
    treeEdges: boundary.trees,
    sheep,
  }
}

/** 摆羊圈的地块（1 起）：第三、第四块 */
export const SHEEP_PEN_PARCELS: readonly number[] = [3, 4]

/** 按解锁名单（0 起 id）摆羊圈：没买下的块不摆；选址找不到贴林草地的那块跳过 */
export function sheepPensOf(
  seed: number,
  tiles: TileMap,
  owned: readonly number[],
  frame: TileFrame = globalFrameOf(DEFAULT_MAP_SIZE),
): readonly SheepPen[] {
  const pens: SheepPen[] = []
  for (const parcel of SHEEP_PEN_PARCELS) {
    if (!owned.includes(parcel - 1)) continue
    const pen = buildSheepPen(seed, tiles, parcel, frame)
    if (pen !== null) pens.push(pen)
  }
  return pens
}
