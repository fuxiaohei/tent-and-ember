/**
 * 采集测试共用的假世界：地面铺草 + 只装关心格子的格子表 + 树石鱼。
 */
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import type { GatherWorld, WorkBounds } from '@src/game/core/gather'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { FishStock } from '@src/game/core/hex/fish'
import { shortestWalk } from '@src/game/core/hex/reach'
import type { MapProps } from '@src/game/core/hex/props'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import type { TreePlacement } from '@src/game/core/hex/trees'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

/** 第 `day` 天 `hour` 点（1 起）的游戏总秒数 */
export const at = (day: number, hour: number): number => (day - 1) * DAY_GAME_SECONDS + hour * 3600

/** 这两格之间要走几格路（路网步数，绕开林石水）：走路计时的基础 */
export const walkSteps = (from: TileCoord, to: TileCoord, world: GatherWorld): number =>
  shortestWalk(from, [to], world.tiles).length - 1

export function tree(col: number, row: number, wood: number): TreePlacement {
  return {
    col, row, cover: 'dense', x: 0, z: 0, scale: 1, yaw: 0,
    tone: 0, variant: 0, bendX: 0, bendZ: 0, swayPhase: 0, swayAmp: 0, swayRate: 0, wood,
  }
}

export function rock(col: number, row: number, stone: number): RockPlacement {
  return { col, row, x: 0, z: 0, scale: 1, yaw: 0, colorIndex: 0, variant: 0, stone }
}

/** 默认地面：关心格子之外铺一层草地当路（可达性要走得动） */
const GROUND_COLS = 12
const GROUND_ROWS = 8

/** 一张只装关心格子的格子表：地面铺草、关心格按 `infos` 覆盖；元素的增删照真表的口径 */
export function tilesOf(infos: Record<string, TileInfo>): TileMap {
  const map = new Map(Object.entries(infos))
  for (let row = 0; row <= GROUND_ROWS; row++) {
    for (let col = 0; col <= GROUND_COLS; col++) {
      const key = `${col},${row}`
      if (!map.has(key)) map.set(key, { inside: true, terrain: 'grass' })
    }
  }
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
  frozen = false,
): GatherWorld {
  return {
    tiles: tilesOf(infos),
    props: { trees: [], rocks: [], deposits: [], ...props },
    fish: new Map(Object.entries(fish)),
    frozen,
  }
}

/** 营地当唯一锚点与放下点的派工范围 */
export const boundsOf = (camp: TileCoord): WorkBounds => ({
  anchors: { wood: [camp], stone: [camp], fish: [camp] },
  drops: [camp],
  roads: [],
})
