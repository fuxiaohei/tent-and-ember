/**
 * 节庆中心落在哪：营地旁第一块能落脚的空地（走得通、没建筑）。
 * 顺序固定，同一张图永远同一格；都占着就落回营地那一格。
 */
import { neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import type { TileMap } from '@src/game/core/hex/tiles'

export function festivalTileOf(
  camp: TileCoord,
  tiles: TileMap,
  sites: readonly { readonly coord: TileCoord }[],
): TileCoord {
  for (const next of neighbors(camp.col, camp.row)) {
    if (!isWalkable(tiles.get(next))) continue
    if (sites.some((site) => sameCoord(site.coord, next))) continue
    return next
  }
  return camp
}
