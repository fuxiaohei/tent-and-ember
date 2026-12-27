/**
 * 采集测试共用的假世界：只装关心格子的格子表 + 树石鱼。
 */
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import type { GatherWorld } from '@src/game/core/gather'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { FishStock } from '@src/game/core/hex/fish'
import type { MapProps } from '@src/game/core/hex/props'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import type { TreePlacement } from '@src/game/core/hex/trees'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

/** 第 `day` 天 `hour` 点（1 起）的游戏总秒数 */
export const at = (day: number, hour: number): number => (day - 1) * DAY_GAME_SECONDS + hour * 3600

export function tree(col: number, row: number, wood: number): TreePlacement {
  return {
    col, row, cover: 'dense', x: 0, z: 0, scale: 1, yaw: 0,
    tone: 0, variant: 0, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0, swayRate: 0, wood,
  }
}

export function rock(col: number, row: number, stone: number): RockPlacement {
  return { col, row, x: 0, z: 0, scale: 1, yaw: 0, colorIndex: 0, variant: 0, stone }
}

/** 一张只装关心格子的格子表：元素的增删照真表的口径 */
export function tilesOf(infos: Record<string, TileInfo>): TileMap {
  const map = new Map(Object.entries(infos))
  const get = (coord: TileCoord): TileInfo | undefined => map.get(tileKey(coord))
  return {
    get,
    withoutElement(coord: TileCoord): TileMap {
      const tile = get(coord)
      if (tile === undefined || tile.element === undefined) return this
      const next = new Map(map)
      next.set(tileKey(coord), { inside: tile.inside, terrain: tile.terrain })
      return tilesOf(Object.fromEntries(next))
    },
    withElement(coord: TileCoord, element: TileInfo['element']): TileMap {
      const tile = get(coord)
      if (tile === undefined || tile.element === element) return this
      const next = new Map(map)
      next.set(tileKey(coord), { ...tile, element })
      return tilesOf(Object.fromEntries(next))
    },
  }
}

export function worldOf(
  infos: Record<string, TileInfo>,
  props: Partial<MapProps> = {},
  fish: Record<string, FishStock> = {},
): GatherWorld {
  return {
    tiles: tilesOf(infos),
    props: { trees: [], rocks: [], deposits: [], ...props },
    fish: new Map(Object.entries(fish)),
  }
}
