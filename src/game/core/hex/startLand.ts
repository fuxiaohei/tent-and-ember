/**
 * 开局那块地：主岛（第一块地）的合成。
 *
 * 算法照老系统 `core/hex/parcels.ts` 的块 0 路径：单块本地帧里长形状与地形，
 * 再按同一份种子铺树石、鱼与格子表。lite 没有买地扩展，一块地拼完整个世界。
 */
import { TERRAIN_PROFILES, type TerrainKind } from '@src/game/core/balance'
import { DEFAULT_MAP_SIZE, mapFrameOf, type MapSize } from '@src/game/core/hex/mapSize'
import { shapeMap, type MapShape } from '@src/game/core/hex/mapShape'
import { buildTerrain } from '@src/game/core/hex/terrainBuild'
import type { TerrainMap } from '@src/game/core/hex/terrain'
import { buildCovers, type TreeCover } from '@src/game/core/hex/trees'
import { buildMapProps, type MapProps } from '@src/game/core/hex/props'
import { buildTileMap, type TileMap } from '@src/game/core/hex/tiles'
import { buildFish, type FishStock } from '@src/game/core/hex/fish'

export interface StartLandOptions {
  readonly seed: number
  /** 地形档，缺省标准 */
  readonly terrain?: TerrainKind
  /** 地图尺寸档，缺省 small */
  readonly size?: MapSize
}

export interface StartLand {
  readonly grid: MapShape
  readonly terrain: TerrainMap
  readonly tiles: TileMap
  readonly props: MapProps
  readonly fish: ReadonlyMap<string, FishStock>
}

/** 合成开局那块地：形状 / 地形 / 树石 / 鱼 / 格子表 */
export function buildStartLand(options: StartLandOptions): StartLand {
  const size = options.size ?? DEFAULT_MAP_SIZE
  const terrainKind = options.terrain ?? 'standard'
  const frame = mapFrameOf(size)
  const grid = shapeMap(frame, options.seed)
  const terrain = buildTerrain(
    frame,
    grid.inside,
    options.seed,
    TERRAIN_PROFILES[size][terrainKind],
  )
  const covers: ReadonlyMap<string, TreeCover> = buildCovers(terrain, options.seed)
  return {
    grid,
    terrain,
    tiles: buildTileMap(frame, terrain, covers),
    props: buildMapProps(terrain, options.seed, covers),
    fish: buildFish(terrain, options.seed),
  }
}
