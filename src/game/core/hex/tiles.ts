/**
 * 格子数据层：坐标 → 这一格的信息。
 *
 * 一格里能挂的东西会越加越多（地形、元素、资源……），所以都收在这里：
 * 生成期建一次，之后一律按坐标查；内部用帧内局部键做稠密数组，查询是 O(1)。
 *
 * 地面元素是会变的（树砍了、石头采了，这一格就空出来），所以改元素不是就地写，
 * 而是 `withoutElement` 交回一张新表 —— 上层按表的引用判断变没变。
 */
import { inFrame, localKey, tileKey, type TileCoord, type TileFrame } from '@src/game/core/hex/coords'
import type { Terrain, TerrainMap } from '@src/game/core/hex/terrain'
import type { TreeCover } from '@src/game/core/hex/trees'

/**
 * 地面元素：地面上立着的东西。
 *
 *   dense-forest / sparse-forest  密林 / 疏林
 *   many-stones / few-stones      岩床 / 砾石边
 *   clay / iron-ore               黏土矿 / 铁矿
 */
export type GroundElement =
  | 'dense-forest'
  | 'sparse-forest'
  | 'many-stones'
  | 'few-stones'
  | 'clay'
  | 'iron-ore'

/** 一格的静态数据 */
export interface TileInfo {
  /** 是否在地块内；地块外的格子为 false */
  readonly inside: boolean
  /** 地表地形 */
  readonly terrain: Terrain
  /** 地面元素：空地 / 白地 / 湖面没有 */
  readonly element?: GroundElement
}

/** 树林元素：密林 / 疏林，格子上立着树 */
export function isForestElement(element: GroundElement | undefined): boolean {
  return element === 'dense-forest' || element === 'sparse-forest'
}

/** 石滩元素：岩床 / 砾石边，格子上摆着石头 */
export function isStoneElement(element: GroundElement | undefined): boolean {
  return element === 'many-stones' || element === 'few-stones'
}

/** 黏土矿 */
export function isClayElement(element: GroundElement | undefined): boolean {
  return element === 'clay'
}

export function isIronOreElement(element: GroundElement | undefined): boolean {
  return element === 'iron-ore'
}

/** 矿点元素：黏土 / 铁矿石 —— 和石头一样是障碍 */
export function isDepositElement(element: GroundElement | undefined): boolean {
  return isClayElement(element) || isIronOreElement(element)
}

export interface TileMap {
  /** 按坐标取这一格的数据；帧外返回 undefined */
  get(coord: TileCoord): TileInfo | undefined
  /**
   * 去掉这一格的地面元素（树 / 石头），交回一张新表：这一格从此按空地算。
   * 本来就没元素的格原样交回同一个对象。
   */
  withoutElement(coord: TileCoord): TileMap
  /**
   * 给这一格补上地面元素（补种长成的林子），交回一张新表。
   * 已经有同样元素的格原样交回同一个对象。
   */
  withElement(coord: TileCoord, element: GroundElement): TileMap
}

/** 岩床 / 砾石边各自对应一档石头 */
function stoneElementOf(terrain: Terrain): GroundElement | undefined {
  if (terrain === 'rocky') return 'many-stones'
  if (terrain === 'gravel') return 'few-stones'
  return undefined
}

/** 树木覆盖 → 地面元素；不长树的格子没有元素 */
function forestElementOf(cover: TreeCover | undefined): GroundElement | undefined {
  if (cover === 'dense') return 'dense-forest'
  if (cover === 'sparse') return 'sparse-forest'
  return undefined
}

/**
 * 建一张帧内的格子数据表。
 *
 * 地块内的格子从地形表取地形与地面元素；地块外的格子是 `inside: false` 的空地，
 * 这样按坐标查总能拿到一个对象，不用先判在不在块内。
 */
export function buildTileMap(
  frame: TileFrame,
  terrain: TerrainMap,
  covers: ReadonlyMap<string, TreeCover>,
  elements?: ReadonlyMap<string, GroundElement>,
): TileMap {
  const tiles: TileInfo[] = Array.from({ length: frame.cols * frame.rows }, () => ({
    inside: false,
    terrain: 'flat',
  }))

  for (const tile of terrain.tiles) {
    const key = localKey(frame, tile.col, tile.row)
    const element =
      elements?.get(tileKey(tile)) ??
      stoneElementOf(tile.terrain) ??
      forestElementOf(covers.get(tileKey(tile)))
    tiles[key] = {
      inside: true,
      terrain: tile.terrain,
      ...(element === undefined ? {} : { element }),
    }
  }

  return tileMapOf(frame, tiles)
}

/** 按一份帧内数组包出查询表：新表与旧表共用没改动的格子 */
function tileMapOf(frame: TileFrame, cells: readonly TileInfo[]): TileMap {
  const get = (coord: TileCoord): TileInfo | undefined => {
    if (!inFrame(frame, coord.col, coord.row)) return undefined
    return cells[localKey(frame, coord.col, coord.row)]
  }
  return {
    get,
    withoutElement(coord: TileCoord): TileMap {
      const tile = get(coord)
      if (tile === undefined || tile.element === undefined) return this
      const next = cells.slice()
      next[localKey(frame, coord.col, coord.row)] = {
        inside: tile.inside,
        terrain: tile.terrain,
      }
      return tileMapOf(frame, next)
    },
    withElement(coord: TileCoord, element: GroundElement): TileMap {
      const tile = get(coord)
      if (tile === undefined || tile.element === element) return this
      const next = cells.slice()
      next[localKey(frame, coord.col, coord.row)] = {
        inside: tile.inside,
        terrain: tile.terrain,
        element,
      }
      return tileMapOf(frame, next)
    },
  }
}
