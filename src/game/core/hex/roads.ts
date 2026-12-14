/**
 * 路：建筑之间踩出来的土路。
 *
 * 数据是一段段的路（相邻两格之间的一段）。新建筑落地时，从它这一格往外接最近的一格路
 * 或最近的建筑，哪个近接哪个 —— 一样近时先接建筑；不绕开建筑，从它旁边过去就行。
 * 之后只把新铺这条链上的路段记下来，路网旁边挨着的格子不会因此凭空多出一段路。
 *
 * 铺路和发车时比一下「路网走线」与「直走」：绕得太远就顺带踩一段直走进图（`shortcutOf`），
 * 只加边、不删旧路。
 *
 * 路线沿最短空地铺：绕开水面、树林、石滩与矿点，走法与可达性检查同一套（`isWalkable`）。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { hexDistance, sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { shortestWalk, tracePath } from '@src/game/core/hex/reach'
import {
  ROAD_SHORTCUT_MIN_SAVED,
  ROAD_SHORTCUT_RATIO,
  STONE_ROAD_SPEED,
} from '@src/game/core/balance'
import type { TileMap } from '@src/game/core/hex/tiles'

/** 一段土路：相邻两格之间 */
export interface RoadLink {
  readonly from: TileCoord
  readonly to: TileCoord
}

/** 村里的路网：已有的路段与已有建筑的格子 */
export interface RoadNetwork {
  readonly roads: readonly RoadLink[]
  readonly sites: readonly TileCoord[]
}

/** 路段键：两端按坐标排序，正着反着算同一段 */
export function linkKey(link: RoadLink): string {
  const from = tileKey(link.from)
  const to = tileKey(link.to)
  return from < to ? `${from}|${to}` : `${to}|${from}`
}

/** 路段经过的格子（去重）：接路时按它找最近的一格 */
export function roadTilesOf(roads: readonly RoadLink[]): TileCoord[] {
  const tiles = new Map<string, TileCoord>()
  for (const link of roads) {
    tiles.set(tileKey(link.from), link.from)
    tiles.set(tileKey(link.to), link.to)
  }
  return [...tiles.values()]
}

/**
 * 从 `origin` 铺到路网上：交回整条路线，两端都含。
 * 一格路都没有、附近也没有建筑（第一座建筑），或者被地形围住走不过去，交回空。
 */
export function roadTo(
  origin: TileCoord,
  network: RoadNetwork,
  tiles: TileMap,
): readonly TileCoord[] {
  const originKey = tileKey(origin)
  const roadTiles = roadTilesOf(network.roads)
  // 起点已经在路上（盖在土路上的建筑）：不用再铺
  if (roadTiles.some((coord) => tileKey(coord) === originKey)) return []
  // 各自找最近的一格；一样近时先接建筑
  const toSites = network.sites.length > 0 ? nearestPath(origin, network.sites, tiles) : []
  const toRoads = roadTiles.length > 0 ? nearestPath(origin, roadTiles, tiles) : []
  if (toSites.length > 0 && (toRoads.length === 0 || toSites.length <= toRoads.length)) {
    return toSites
  }
  return toRoads
}

/** 从 `origin` 走到最近的一格 `targets` 上；走不到、或者起点就在目标里交回空 */
function nearestPath(
  origin: TileCoord,
  targets: readonly TileCoord[],
  tiles: TileMap,
): readonly TileCoord[] {
  const path = shortestWalk(origin, targets, tiles)
  return path.length <= 1 ? [] : path
}

/**
 * 从 `from` 到 `to`：路网走线比直走明显绕时，交回那条直走线；否则交回空。
 *
 * 阈值挡住小幅抖动：要同时省下 `ROAD_SHORTCUT_MIN_SAVED` 段、并且绕出一半以上
 * （路网 ≥ 直走 × `ROAD_SHORTCUT_RATIO`）。近道本身还要短：超过 `maxSegments` 段就不补
 * （通用上限是 `ROAD_SHORTCUT_MAX_LENGTH`，落地时传更严的）。直走不通、路网不连通、
 * 起终点同格或相邻都交回空。交回的是要新踩的走线，并入用 `withLinks`（只加边，旧路不删）。
 */
export function shortcutOf(
  from: TileCoord,
  to: TileCoord,
  roads: readonly RoadLink[],
  tiles: TileMap,
  maxSegments: number,
): readonly TileCoord[] {
  if (sameCoord(from, to) || hexDistance(from, to) <= 1) return []
  const walk = shortestWalk(from, [to], tiles)
  if (walk.length <= 1) return []
  if (walk.length - 1 > maxSegments) return []
  const routed = roadPath(from, to, roads)
  if (routed.length <= 1) return []
  const saved = routed.length - walk.length
  if (saved < ROAD_SHORTCUT_MIN_SAVED) return []
  return routed.length >= walk.length * ROAD_SHORTCUT_RATIO ? walk : []
}

/**
 * 在路网上从 `from` 走到 `to`：路段就是邻接边。
 * 两端同格交回一格；不连通交回空。
 */
export function roadPath(
  from: TileCoord,
  to: TileCoord,
  roads: readonly RoadLink[],
): readonly TileCoord[] {
  if (sameCoord(from, to)) return [from]
  const adjacency = new Map<string, TileCoord[]>()
  const link = (a: TileCoord, b: TileCoord): void => {
    const list = adjacency.get(tileKey(a))
    if (list === undefined) adjacency.set(tileKey(a), [b])
    else list.push(b)
  }
  for (const road of roads) {
    link(road.from, road.to)
    link(road.to, road.from)
  }
  if (!adjacency.has(tileKey(from)) || !adjacency.has(tileKey(to))) return []
  const parents = new Map<string, TileCoord | null>([[tileKey(from), null]])
  const queue: TileCoord[] = [from]
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!
    for (const next of adjacency.get(tileKey(current)) ?? []) {
      const key = tileKey(next)
      if (parents.has(key)) continue
      parents.set(key, current)
      if (sameCoord(next, to)) return tracePath(parents, next)
      queue.push(next)
    }
  }
  return []
}

/**
 * 从 `from` 走到 `to`：先走已有路网；路网不通退到空地最短路；
 * 再不行按 `fallback` 决定直连还是交回空（绕营地的那条路要自己兜底）。
 */
export function routeBetween(
  from: TileCoord,
  to: TileCoord,
  roads: readonly RoadLink[],
  tiles: TileMap,
  fallback = true,
): readonly TileCoord[] {
  const route = roadPath(from, to, roads)
  if (route.length > 0) return route
  const walk = shortestWalk(from, [to], tiles)
  if (walk.length > 0) return walk
  return fallback ? [from, to] : []
}

/** 一条路线走了几条边；路线为空时按两端六边距兜底 */
export function routeEdges(
  route: readonly TileCoord[],
  from: TileCoord,
  to: TileCoord,
): number {
  return route.length > 1 ? route.length - 1 : hexDistance(from, to)
}

/** 科技 owned 里有没有石板路 */
export function stoneRoadsOf(owned: readonly string[] | undefined): boolean {
  return owned?.includes('stone-roads') === true
}

/** 两格之间是不是已记下的路段 */
export function hasRoadLink(
  a: TileCoord,
  b: TileCoord,
  roads: readonly RoadLink[],
): boolean {
  const target = linkKey({ from: a, to: b })
  return roads.some((link) => linkKey(link) === target)
}

/**
 * 沿一条路线走的总耗时秒数。
 *
 * 买下石板路时，路线中已在 `roads` 里的边按 `STONE_ROAD_SPEED` 提速；
 * 其余边保持原速。路线缺省（长度 ≤ 1）时按六边距兜底，全部算非路面。
 */
export function routeTravelSeconds(
  route: readonly TileCoord[],
  from: TileCoord,
  to: TileCoord,
  roads: readonly RoadLink[],
  perEdgeSeconds: number,
  stoneRoads: boolean,
): number {
  const edges = routeEdges(route, from, to)
  if (!stoneRoads || edges <= 0 || route.length <= 1) return edges * perEdgeSeconds
  const roadKeys = new Set(roads.map(linkKey))
  let roadEdges = 0
  for (let index = 1; index < route.length; index++) {
    const key = linkKey({ from: route[index - 1]!, to: route[index]! })
    if (roadKeys.has(key)) roadEdges += 1
  }
  const offRoad = Math.max(0, edges - roadEdges)
  return (offRoad + roadEdges / STONE_ROAD_SPEED) * perEdgeSeconds
}

/**
 * 把新路线并成路段：路线上相邻的两格各是一段，已有的路段不重复记。
 * 一段都没多出来就原样交回同一份数组 —— 世界快照按引用判断变没变。
 */
export function withLinks(
  roads: readonly RoadLink[],
  path: readonly TileCoord[],
): readonly RoadLink[] {
  if (path.length < 2) return roads
  const known = new Set(roads.map(linkKey))
  const added: RoadLink[] = []
  for (let index = 1; index < path.length; index++) {
    const link = { from: path[index - 1]!, to: path[index]! }
    const key = linkKey(link)
    if (known.has(key)) continue
    known.add(key)
    added.push(link)
  }
  return added.length === 0 ? roads : [...roads, ...added]
}
