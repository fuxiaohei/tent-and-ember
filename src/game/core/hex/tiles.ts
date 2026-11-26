/**
 * 格子数据层：坐标 → 这一格的信息。
 *
 * 一格里能挂的东西会越加越多（地形、建筑、资源……），所以都收在这里：
 * 生成期建一次，之后一律按坐标查；内部用帧内局部键做稠密数组，查询是 O(1)。
 */
import { inFrame, localKey, type TileCoord, type TileFrame } from '@src/game/core/hex/coords'
import type { Terrain, TerrainMap } from '@src/game/core/hex/terrain'

/** 一格的静态数据 */
export interface TileInfo {
  /** 是否在地块内；地块外的格子为 false */
  readonly inside: boolean
  /** 地表地形 */
  readonly terrain: Terrain
}

export interface TileMap {
  /** 按坐标取这一格的数据；帧外返回 undefined */
  get(coord: TileCoord): TileInfo | undefined
}

/**
 * 建一张帧内的格子数据表。
 *
 * 地块内的格子从地形表取地形；地块外的格子是 `inside: false` 的空地，
 * 这样按坐标查总能拿到一个对象，不用先判在不在块内。
 */
export function buildTileMap(frame: TileFrame, terrain: TerrainMap): TileMap {
  const tiles: TileInfo[] = Array.from({ length: frame.cols * frame.rows }, () => ({
    inside: false,
    terrain: 'flat',
  }))

  for (const tile of terrain.tiles) {
    tiles[localKey(frame, tile.col, tile.row)] = { inside: true, terrain: tile.terrain }
  }

  return {
    get(coord: TileCoord): TileInfo | undefined {
      if (!inFrame(frame, coord.col, coord.row)) return undefined
      return tiles[localKey(frame, coord.col, coord.row)]
    },
  }
}
