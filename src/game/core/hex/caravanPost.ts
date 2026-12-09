/**
 * 商队出现点：市场落下时挑「地图边缘的一格」，旗标就立在那儿。
 *
 * 候选 = 地图边缘的格（地块内、六邻里至少一格在地块外）、非水面、没被工地占、
 * 没被田占、也不贴着任何工地（与「建筑隔一格」同规则）；候选排序先比能不能一路空地走到市场，
 * 再比无树无石，再比格心直线离市场最近，同距取 `cells` 行序在前的。
 * 挑定就写进存档，砍树 / 采石都不再挪它；读档发现它走不到市场才重挑。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  hexDistance,
  neighbors,
  sameCoord,
  tileCenter,
  type TileCoord,
} from '@src/game/core/hex/coords'
import { siteCovers } from '@src/game/core/construction'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import { isForestElement, isStoneElement, type TileMap } from '@src/game/core/hex/tiles'
import { shortestWalk } from '@src/game/core/hex/reach'

/** 这一格六邻里有没有工地的格（含附属格）：出现点跟建筑一样要隔一格 */
function touchesSite(
  sites: readonly { readonly coord: TileCoord; readonly annexes?: readonly TileCoord[] }[],
  coord: TileCoord,
): boolean {
  return sites.some(
    (site) =>
      hexDistance(coord, site.coord) === 1 ||
      (site.annexes?.some((annex) => hexDistance(coord, annex) === 1) ?? false),
  )
}

/**
 * 商队出现点那一格：挑不出候选（边缘格全是水 / 被占）时回 `null`，就不立旗标。
 * `cells` 是地块格子（行优先）——同距时的先后就按它的顺序。
 */
export function caravanPostOf(
  cells: readonly TileCoord[],
  tiles: TileMap,
  sites: readonly { readonly coord: TileCoord; readonly annexes?: readonly TileCoord[] }[],
  market: TileCoord,
  fields: readonly TileCoord[] = [],
): TileCoord | null {
  const target = tileCenter(market.col, market.row)
  let best: TileCoord | null = null
  let bestReachable = false
  let bestClear = false
  let bestDistance = Number.POSITIVE_INFINITY
  for (const cell of cells) {
    const tile = tiles.get(cell)
    if (tile === undefined || !tile.inside || isWaterTerrain(tile.terrain)) continue
    if (!neighbors(cell.col, cell.row).some((next) => tiles.get(next)?.inside !== true)) continue
    if (siteCovers(sites, cell) || touchesSite(sites, cell)) continue
    if (fields.some((field) => sameCoord(field, cell))) continue
    const center = tileCenter(cell.col, cell.row)
    const distance = (center.x - target.x) ** 2 + (center.z - target.z) ** 2
    const clear = !isForestElement(tile.element) && !isStoneElement(tile.element)
    // 走不到市场的格再近再空也白搭，商队路线到不了这儿
    const reachable = shortestWalk(cell, [market], tiles).length > 0
    const better =
      best === null ||
      (reachable && !bestReachable) ||
      (reachable === bestReachable && clear && !bestClear) ||
      (reachable === bestReachable && clear === bestClear && distance < bestDistance)
    if (!better) continue
    best = cell
    bestReachable = reachable
    bestClear = clear
    bestDistance = distance
  }
  return best
}
