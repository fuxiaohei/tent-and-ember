/**
 * 整张大图（48×60）的合成：形状 / 地形 / 树石 / 矿点 / 羊圈 / 鱼 / 格子表。
 *
 * 一次算完整图，露出多少由扩大档位（`core/hex/expand.ts`）决定。
 * 地形**按区合成**：起始窗与每个扩大环各自长一份「一小张图」的湖 / 林 / 石，
 * 不是把一张大图线性摊开 —— 每露出一块，资源都等价于一张地图。
 * 矿点只在扩大环（起始窗外圈起）：每环一片黏土贴湖岸、一片铁借石滩 —— 扩大就有。
 * 羊圈同理：只在扩大环，每环一个，起始窗不放。
 */
import { TERRAIN_PROFILES, type TerrainKind } from '@src/game/core/balance'
import { inFrame, localKey, tileKey, type TileCoord, type TileFrame } from '@src/game/core/hex/coords'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import type { TerrainMap, TerrainTile } from '@src/game/core/hex/terrain'
import { buildCovers, buildTrees, type TreeCover } from '@src/game/core/hex/trees'
import { type MapProps } from '@src/game/core/hex/props'
import { buildTileMap, type GroundElement, type TileMap } from '@src/game/core/hex/tiles'
import { buildFish, type FishStock } from '@src/game/core/hex/fish'
import { buildDeposits, type DepositPlacement } from '@src/game/core/hex/deposits'
import { buildRocks } from '@src/game/core/hex/rocks'
import { buildSheepPen, type SheepPen } from '@src/game/core/hex/sheepPen'
import { mixSeed } from '@src/game/core/random'
import { MAX_FRAME, TIER_COUNT, ringCells, tierCells } from '@src/game/core/hex/expand'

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
}

/** 找羊圈先换几个种子贴树林选址；都找不到再放宽到不要求树林 */
const PEN_SEED_TRIES = 4
const PEN_SEED_SALT = 0x51ee5

/** 一个扩大环里的羊圈：找不到贴树林的草地就换种子，最后放宽条件兜底 */
function ringSheepPen(
  seed: number,
  tiles: TileMap,
  region: ReadonlySet<number>,
  frame: TileFrame,
  ring: number,
): SheepPen | null {
  for (let attempt = 0; attempt < PEN_SEED_TRIES; attempt++) {
    const pen = buildSheepPen(mixSeed(seed, PEN_SEED_SALT, ring, attempt), tiles, region, frame)
    if (pen !== null) return pen
  }
  return buildSheepPen(
    mixSeed(seed, PEN_SEED_SALT, ring, PEN_SEED_TRIES),
    tiles,
    region,
    frame,
    true,
  )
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
    const regionTerrain = buildTerrain(frame, region, seed, TERRAIN_PROFILES.small[terrainKind])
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

  // 覆盖按区摇：每区自己的林相
  const covers = new Map<string, TreeCover>()
  const regionCovers = composed.map((each) => {
    const regionTerrain: TerrainMap = { tiles: each.tiles, terrainAt: terrain.terrainAt }
    const regionCover = buildCovers(regionTerrain, each.seed)
    for (const [key, cover] of regionCover) covers.set(key, cover)
    return regionCover
  })

  // 矿点只在扩大环：每环一片黏土 + 一片铁，起始窗不放（矿是扩出来的资源）
  const deposits: DepositPlacement[] = []
  for (let index = 1; index < regions.length; index++) {
    const region = regions[index]!
    const forbidden = new Set<number>()
    for (const key of grid.inside) if (!region.has(key)) forbidden.add(key)
    deposits.push(
      ...buildDeposits({
        frame,
        size: 'small',
        terrain,
        covers,
        land: region,
        forbidden,
        seed: composed[index]!.seed,
      }),
    )
  }

  // 矿点盖掉的格清树、清石头；矿点本身走地面元素
  const depositKeys = new Set(deposits.map((deposit) => tileKey(deposit)))
  for (const key of [...covers.keys()]) if (depositKeys.has(key)) covers.delete(key)
  for (const regionCover of regionCovers) {
    for (const key of [...regionCover.keys()]) if (depositKeys.has(key)) regionCover.delete(key)
  }
  const trees = composed.flatMap((each, index) => {
    const regionTerrain: TerrainMap = { tiles: each.tiles, terrainAt: terrain.terrainAt }
    return buildTrees(regionTerrain, each.seed, regionCovers[index]!)
  })
  const rocks = buildRocks(terrain, options.seed).filter(
    (rock) => !depositKeys.has(tileKey(rock)),
  )
  const depositElements = new Map<string, GroundElement>()
  for (const deposit of deposits) {
    depositElements.set(tileKey(deposit), deposit.kind)
  }
  const tiles = buildTileMap(frame, terrain, covers, depositElements)
  // 羊圈只在扩大环：每环一个，起始窗不放（羊圈是扩出来的）
  const pens: SheepPen[] = []
  for (let index = 1; index < regions.length; index++) {
    const pen = ringSheepPen(options.seed, tiles, regions[index]!, frame, index)
    if (pen !== null) pens.push(pen)
  }
  return {
    grid,
    terrain,
    tiles,
    props: {
      trees: trees.filter((tree) => !depositKeys.has(tileKey(tree))),
      rocks,
      deposits,
    },
    fish: buildFish(terrain, options.seed),
    pens,
  }
}
