/**
 * 整张大图（48×60）的合成：形状 / 地形 / 树石 / 矿点 / 羊圈 / 鱼 / 格子表。
 *
 * 一次算完整图，露出多少由扩大档位（`core/hex/expand.ts`）决定。
 * 地形**按区合成**：起始窗与每个扩大环各自长一份「一小张图」的湖 / 林 / 石，
 * 不是把一张大图线性摊开。挖湖守「整块地要连通」，环带区窄，可能整区没有湖。
 * 矿点只在扩大环（起始窗外圈起）：每环一片黏土贴湖岸、一片铁借石滩 —— 扩大就有。
 * 羊圈同理：起始窗不放，第一环一群、外环两群。
 */
import { GATHER_RANGE_TILES, TERRAIN_PROFILES, type TerrainKind } from '@src/game/core/balance'
import {
  decodeLocalKey,
  hexDistance,
  inFrame,
  localKey,
  neighbors,
  tileKey,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { DEFAULT_MAP_SIZE } from '@src/game/core/hex/mapSize'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import type { TerrainMap, TerrainTile } from '@src/game/core/hex/terrain'
import { buildCovers, buildTrees, type TreeCover } from '@src/game/core/hex/trees'
import { tileStoneOf, tileWoodOf, type MapProps } from '@src/game/core/hex/props'
import { buildTileMap, isForestElement, isStoneElement, type GroundElement, type TileMap } from '@src/game/core/hex/tiles'
import { buildFish, type FishStock } from '@src/game/core/hex/fish'
import { buildDeposits, type DepositPlacement } from '@src/game/core/hex/deposits'
import { buildRocks } from '@src/game/core/hex/rocks'
import { buildSheepPen, type SheepPen } from '@src/game/core/hex/sheepPen'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { mixSeed } from '@src/game/core/random'
import { MAX_FRAME, TIER_COUNT, ringCells, tierCells, tierFrame } from '@src/game/core/hex/expand'

export interface GrandLandOptions {
  readonly seed: number
  /** 地形档，缺省标准 */
  readonly terrain?: TerrainKind
}

export interface GrandLand {
  readonly grid: MapShape
  readonly terrain: TerrainMap
  readonly tiles: TileMap
  readonly props: MapProps
  readonly fish: ReadonlyMap<string, FishStock>
  /** 羊圈：只在扩大环，每环一个 */
  readonly pens: readonly SheepPen[]
  /** 营地：起始窗里环上空地最多的空地格（同数按离窗心近、row、col） */
  readonly camp: TileCoord
}

/** 这一格周围（六邻）的空地格数：营地要个敞亮的院子，闲逛有的走 */
function ringEmptyOf(tiles: TileMap, cell: TileCoord): number {
  return neighbors(cell.col, cell.row).filter((coord) => {
    const tile = tiles.get(coord)
    return (
      tile !== undefined &&
      tile.inside &&
      !isWaterTerrain(tile.terrain) &&
      tile.element === undefined
    )
  }).length
}

/** 营地采集范围内三种资源的齐法：位 0 树、位 1 石、位 2 有鱼的水 */
function kindsNear(
  tiles: TileMap,
  props: MapProps,
  fish: ReadonlyMap<string, FishStock>,
  camp: TileCoord,
): number {
  let kinds = 0
  for (let row = camp.row - GATHER_RANGE_TILES; row <= camp.row + GATHER_RANGE_TILES; row++) {
    for (let col = camp.col - GATHER_RANGE_TILES; col <= camp.col + GATHER_RANGE_TILES; col++) {
      const coord = { col, row }
      if (hexDistance(camp, coord) > GATHER_RANGE_TILES) continue
      const tile = tiles.get(coord)
      if (tile === undefined || !tile.inside) continue
      if (isForestElement(tile.element) && tileWoodOf(props, coord) > 0) kinds |= 1
      if (isStoneElement(tile.element) && tileStoneOf(props, coord) > 0) kinds |= 2
      if (isWaterTerrain(tile.terrain) && (fish.get(tileKey(coord))?.current ?? 0) > 0) kinds |= 4
    }
  }
  return kinds
}

/**
 * 营地选址：起始窗里的空地格，**采集范围内树 / 石 / 鱼三种齐的优先**（派工开得了张），
 * 其次环上空地最多的，同数按离窗心近、row、col。
 */
function campTileOf(
  tiles: TileMap,
  props: MapProps,
  fish: ReadonlyMap<string, FishStock>,
): TileCoord {
  const window = tierFrame(0)
  const center = {
    col: Math.floor(window.x + window.cols / 2),
    row: Math.floor(window.y + window.rows / 2),
  }
  let best: TileCoord = center
  let bestScore: readonly [number, number, number, number] | null = null
  for (const key of tierCells(0)) {
    const cell = decodeLocalKey(MAX_FRAME, key)
    const tile = tiles.get(cell)
    if (tile === undefined || !tile.inside || isWaterTerrain(tile.terrain)) continue
    if (tile.element !== undefined) continue
    const score: readonly [number, number, number, number] = [
      kindsNear(tiles, props, fish, cell) === 7 ? 0 : 1,
      -ringEmptyOf(tiles, cell),
      hexDistance(center, cell),
      cell.row * MAX_FRAME.cols + cell.col,
    ]
    const better =
      bestScore === null ||
      score[0] < bestScore[0] ||
      (score[0] === bestScore[0] &&
        (score[1] < bestScore[1] ||
          (score[1] === bestScore[1] &&
            (score[2] < bestScore[2] || (score[2] === bestScore[2] && score[3] < bestScore[3])))))
    if (better) {
      best = cell
      bestScore = score
    }
  }
  return best
}

/** 找羊圈先换几个种子贴树林选址；都找不到再放宽到不要求树林 */
const PEN_SEED_TRIES = 4
const PEN_SEED_SALT = 0x51ee5

/** 每个区放几群羊圈：起始窗不放，第一环一群、外环两群 */
const PENS_PER_REGION: readonly number[] = [0, 1, 2]

/** 一群圈占的格连四周缓冲：下一群至少隔两格，不贴着上一群 */
const PEN_GAP = 2

/** 一个区里的第 slot 群羊圈：找不到贴树林的草地就换种子，最后放宽条件兜底 */
function ringSheepPen(
  seed: number,
  tiles: TileMap,
  region: ReadonlySet<number>,
  frame: TileFrame,
  ring: number,
  slot: number,
  taken: ReadonlySet<number>,
): SheepPen | null {
  for (let attempt = 0; attempt < PEN_SEED_TRIES; attempt++) {
    const pen = buildSheepPen(
      mixSeed(seed, PEN_SEED_SALT, ring, slot, attempt),
      tiles,
      region,
      frame,
      false,
      taken,
    )
    if (pen !== null) return pen
  }
  return buildSheepPen(
    mixSeed(seed, PEN_SEED_SALT, ring, slot, PEN_SEED_TRIES),
    tiles,
    region,
    frame,
    true,
    taken,
  )
}

/** 把这群圈的格与四周 `PEN_GAP` 格的缓冲记进 taken */
function markTaken(taken: Set<number>, cells: readonly TileCoord[], frame: TileFrame): void {
  let frontier = [...cells]
  for (let step = 0; step <= PEN_GAP; step++) {
    const next: TileCoord[] = []
    for (const at of frontier) {
      if (!inFrame(frame, at.col, at.row)) continue
      const key = localKey(frame, at.col, at.row)
      if (taken.has(key)) continue
      taken.add(key)
      next.push(...neighbors(at.col, at.row))
    }
    frontier = next
  }
}

/** 三个区：起始窗、每个扩大环 —— 各自都在岛上 */
function regionsOf(grid: MapShape): Set<number>[] {
  const regions: Set<number>[] = []
  for (let tier = 0; tier < TIER_COUNT; tier++) {
    const window = tier === 0 ? tierCells(0) : ringCells(tier)
    const region = new Set<number>()
    for (const key of grid.inside) if (window.has(key)) region.add(key)
    regions.push(region)
  }
  return regions
}

/** 合成整张大图：形状 / 地形（按区）/ 树石 / 矿点 / 鱼 / 格子表 */
export function buildGrandLand(options: GrandLandOptions): GrandLand {
  const terrainKind = options.terrain ?? 'standard'
  const frame = MAX_FRAME
  const grid = shapeMap(frame, options.seed)
  const regions = regionsOf(grid)
  const keyOf = (coord: TileCoord): number => localKey(frame, coord.col, coord.row)

  // 地形按区合成：每区一小张图的湖 / 林 / 石，靠区界自然接上
  const tilesByKey = new Map<number, TerrainTile>()
  const composed: { tiles: readonly TerrainTile[]; seed: number }[] = []
  regions.forEach((region, index) => {
    const seed = options.seed + index
    const regionTerrain = buildTerrain(frame, region, seed, TERRAIN_PROFILES[DEFAULT_MAP_SIZE][terrainKind])
    for (const tile of regionTerrain.tiles) tilesByKey.set(keyOf(tile), tile)
    composed.push({ tiles: regionTerrain.tiles, seed })
  })
  const merged = [...tilesByKey.values()].sort((a, b) => a.row - b.row || a.col - b.col)
  const byKey = new Map(merged.map((tile) => [keyOf(tile), tile.terrain]))
  const terrain: TerrainMap = {
    tiles: merged,
    terrainAt: (col, row) =>
      inFrame(frame, col, row) ? byKey.get(localKey(frame, col, row)) : undefined,
  }
  /** 区的地形视图：区里的格，查地形走全图 */
  const viewOf = (tiles: readonly TerrainTile[]): TerrainMap => ({
    tiles,
    terrainAt: terrain.terrainAt,
  })

  // 覆盖按区摇：每区自己的林相，汇进一张全局覆盖表
  const covers = new Map<string, TreeCover>()
  composed.forEach((each) => {
    for (const [key, cover] of buildCovers(viewOf(each.tiles), each.seed)) covers.set(key, cover)
  })

  // 矿点只在扩大环：每环一片黏土 + 一片铁，起始窗不放（矿是扩出来的资源）
  const deposits: DepositPlacement[] = []
  for (let index = 1; index < regions.length; index++) {
    deposits.push(
      ...buildDeposits({
        frame,
        terrain,
        covers,
        land: regions[index]!,
        seed: composed[index]!.seed,
      }),
    )
  }

  // 矿点盖掉的格清树、清石头；矿点本身走地面元素
  const depositKeys = new Set(deposits.map((deposit) => tileKey(deposit)))
  for (const key of [...covers.keys()]) if (depositKeys.has(key)) covers.delete(key)
  const trees = composed.flatMap((each) => buildTrees(viewOf(each.tiles), each.seed, covers))
  const rocks = buildRocks(terrain, options.seed).filter(
    (rock) => !depositKeys.has(tileKey(rock)),
  )
  const depositElements = new Map<string, GroundElement>()
  for (const deposit of deposits) {
    depositElements.set(tileKey(deposit), deposit.kind)
  }
  const tiles = buildTileMap(frame, terrain, covers, depositElements)
  // 羊圈按区合成：起始窗不放（羊圈是扩出来的），第一环一群、外环两群
  const pens: SheepPen[] = []
  const taken = new Set<number>()
  for (const [index, count] of PENS_PER_REGION.entries()) {
    for (let slot = 0; slot < count; slot++) {
      const pen = ringSheepPen(options.seed, tiles, regions[index]!, frame, index, slot, taken)
      if (pen === null) continue
      pens.push(pen)
      markTaken(taken, pen.cells, frame)
    }
  }
  const props: MapProps = {
    trees: trees.filter((tree) => !depositKeys.has(tileKey(tree))),
    rocks,
    deposits,
  }
  const fish = buildFish(terrain, options.seed)
  return {
    grid,
    terrain,
    tiles,
    props,
    fish,
    pens,
    camp: campTileOf(tiles, props, fish),
  }
}
