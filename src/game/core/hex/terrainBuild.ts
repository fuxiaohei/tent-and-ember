/**
 * 地形分布的总装：林片 → 小径 → 湖 → 石滩 → 光晕，每格落一个地形。
 */
import {
  decodeLocalKey,
  hexDistance,
  inFrame,
  localKey,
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
import type { TerrainProfile } from '@src/game/core/balance'
import type { Terrain, TerrainMap, TerrainTile } from '@src/game/core/hex/terrain'

/**
 * 构建地形分布：地块格集合（帧内局部键）→ 每格一个地形。
 *
 * 输入顺序不影响结果：内部按局部键排序，ECS 查询顺序与测试传参顺序都无所谓。
 */
export function buildTerrain(
  frame: TileFrame,
  land: ReadonlySet<number>,
  seed: number,
  profile: TerrainProfile,
): TerrainMap {
  const tiles: TileCoord[] = [...land]
    .sort((a, b) => a - b)
    .map((key) => decodeLocalKey(frame, key))
  if (tiles.length === 0) {
    return { tiles: [], terrainAt: () => undefined }
  }

  const landSet = new Set(tiles.map((tile) => localKey(frame, tile.col, tile.row)))
  const centers = placeCenters(frame, tiles, landSet, seed, profile)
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
  carveLakes(frame, landSet, terrain, seed, profile)
  // 石滩盖过绿地：先落石滩，光晕和白地补绿都要绕开它
  carveStones(frame, tiles, landSet, terrain, seed, profile)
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
