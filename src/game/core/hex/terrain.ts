/**
 * 地表地形分布：白底上一片一片的绿地，藕断丝连；上面再落 3 片石滩。
 *
 * 绿地算法照搬 little-hometown 的 `core/terrain/forest.ts`（林片中心 → 密/疏 → 小径 → 光晕），
 * 石滩照搬同项目的 `core/terrain/rocks.ts`（总数/片数 → 挑片心 → 评分生长 → 间隔环），
 * 内湖照搬同项目的 `core/hex/island.ts`（离边缘筛内部 → 湖心评分 → 评分生长 → 连通校验），
 * 但产物不是「森林覆盖 + 树木 + 石头模型」，而是**每格一个地形**：
 *
 *   forest  深绿：密林核心       ← 到最近林片中心 ≤ 密林半径（原 密林底板）
 *   grass   中绿：疏林带 / 小径   ← ≤ 疏林半径（原 疏林底板）
 *   meadow  浅绿：光晕区         ← 林地外 1~2 圈里评分够低的格（原 光晕 lv2）
 *   rocky   深暖灰：岩床         ← 石滩片心那一格（原 石头 cover = many）
 *   gravel  浅暖灰：砾石边       ← 石片里其余所有格（原 cover = few）
 *   lake    浅蓝：浅水           ← 湖岸一圈 + 环 1 / 2 里没转深的格（原版 lake 的浅色档）
 *   deeplake 深蓝：深水          ← 湖内按离岸环数 50% / 80% / 100% 转深
 *   flat    白底：其余地块（项目现有默认地形，颜色不变）
 *
 * 原版光晕有 3 圈，这里只用 2 圈：第三圈留在 flat 白底上，地块才有空地。
 * 只产出数据，不依赖 three / DOM；同一个 seed 永远同一张图（无 `Math.random`）。
 */

import {
  decodeLocalKey,
  hexDistance,
  inFrame,
  localKey,
  neighbors,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { valueNoise } from '@src/game/core/random'
import {
  applyHalo,
  DENSE_NOISE,
  DENSE_RADIUS,
  EDGE_SALT,
  linkCenters,
  placeCenters,
  SPARSE_NOISE,
  SPARSE_RADIUS,
} from '@src/game/core/hex/terrainForest'
import { carveLakes } from '@src/game/core/hex/terrainLake'
import { carveStones } from '@src/game/core/hex/terrainStone'

/**
 * 地形：前四档是由疏到密的绿阶，后两档是石滩（岩床 / 砾石边），最后两档是湖。
 */
export type Terrain =
  | 'flat'
  | 'meadow'
  | 'grass'
  | 'forest'
  | 'rocky'
  | 'gravel'
  | 'lake'
  | 'deeplake'

/**
 * 由疏到密的唯一顺序：前四档是绿阶，石头、水接在后面（不参与绿阶的档位比较）。
 */
export const TERRAIN_ORDER: readonly Terrain[] = [
  'flat',
  'meadow',
  'grass',
  'forest',
  'rocky',
  'gravel',
  'lake',
  'deeplake',
]

/** 是不是水：浅湖与深湖在树、石头、光晕、地面元素里一视同仁 */
export function isWaterTerrain(terrain: Terrain | undefined): boolean {
  return terrain === 'lake' || terrain === 'deeplake'
}

export interface TerrainTile extends TileCoord {
  readonly terrain: Terrain
}

export interface TerrainMap {
  /** 地块内的地形格，按坐标升序 */
  readonly tiles: readonly TerrainTile[]
  /** 按坐标取地形；地块外与帧外返回 undefined */
  terrainAt(col: number, row: number): Terrain | undefined
}

/** 一格有几个陆地邻居（越靠地块内部越像林片中心） */
export function landNeighborCount(
  frame: TileFrame,
  land: ReadonlySet<number>,
  tile: TileCoord,
): number {
  let count = 0
  for (const n of neighbors(tile.col, tile.row)) {
    if (inFrame(frame, n.col, n.row) && land.has(localKey(frame, n.col, n.row))) count++
  }
  return count
}

/**
 * 构建地形分布：地块格集合（帧内局部键）→ 每格一个地形。
 *
 * 输入顺序不影响结果：内部按局部键排序，ECS 查询顺序与测试传参顺序都无所谓。
 */
export function buildTerrain(
  frame: TileFrame,
  land: ReadonlySet<number>,
  seed: number,
): TerrainMap {
  const tiles: TileCoord[] = [...land]
    .sort((a, b) => a - b)
    .map((key) => decodeLocalKey(frame, key))
  if (tiles.length === 0) {
    return { tiles: [], terrainAt: () => undefined }
  }

  const landSet = new Set(tiles.map((tile) => localKey(frame, tile.col, tile.row)))
  const centers = placeCenters(frame, tiles, landSet, seed)
  const terrain = new Map<number, Terrain>()

  for (const tile of tiles) {
    let nearest = Infinity
    for (const center of centers) nearest = Math.min(nearest, hexDistance(center, tile))

    const edgeNoise = valueNoise(tile.col * 0.42 + 3.7, tile.row * 0.42 + 8.2, seed ^ EDGE_SALT)
    const denseRadius = DENSE_RADIUS + DENSE_NOISE * edgeNoise
    const sparseRadius = SPARSE_RADIUS + SPARSE_NOISE * edgeNoise
    const key = localKey(frame, tile.col, tile.row)
    if (nearest <= denseRadius) terrain.set(key, 'forest')
    else if (nearest <= sparseRadius) terrain.set(key, 'grass')
    else terrain.set(key, 'flat')
  }

  linkCenters(frame, centers, landSet, terrain, seed)
  // 内湖盖过绿地：石滩与光晕都要绕开水格
  carveLakes(frame, landSet, terrain, seed)
  // 石滩盖过绿地：先落石滩，光晕和白地补绿都要绕开它
  carveStones(frame, tiles, landSet, terrain, seed)
  applyHalo(frame, landSet, terrain, seed)

  const output: TerrainTile[] = tiles.map((tile) => ({
    ...tile,
    terrain: terrain.get(localKey(frame, tile.col, tile.row)) ?? 'flat',
  }))

  return {
    tiles: output,
    terrainAt: (col, row) => {
      if (!inFrame(frame, col, row)) return undefined
      const key = localKey(frame, col, row)
      return landSet.has(key) ? (terrain.get(key) ?? 'flat') : undefined
    },
  }
}
