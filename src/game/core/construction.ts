/**
 * 建造：扣料开工、进度条推满成形；一格一座。
 *
 * 费用 / 工期 / 床位的数在 `core/balance.ts`（`BUILDING_SPECS`）；这里只做账 ——
 * 能不能建、开工扣料、推进进度，以及由建筑派生的床位 / 放下点 / 采集锚点。
 * 营地不进可建表：升营走纪元线。
 *
 * 只产数据，不依赖 three / DOM。
 */
import {
  BUILDING_SPECS,
  type BuildingSpec,
} from '@src/game/core/balance'
import { neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { isWalkable } from '@src/game/core/hex/reach'
import { isWaterTerrain } from '@src/game/core/hex/terrain'
import type { TileMap } from '@src/game/core/hex/tiles'
import {
  type GatherResource,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import { VILLAGER_COUNT } from '@src/game/core/villagers'

/** 可建的五种：居所 / 仓库 / 三座工位（营地走纪元线，不进这张表） */
export type BuildingKind = 'home' | 'warehouse' | 'wood-camp' | 'stone-camp' | 'fishery'

/** 可建表的摆序：小菜单按这个排 */
export const BUILDING_KINDS: readonly BuildingKind[] = [
  'home',
  'warehouse',
  'wood-camp',
  'stone-camp',
  'fishery',
]

/** 一座建筑的账：进度推满 = 成形 */
export interface Building {
  readonly kind: BuildingKind
  readonly coord: TileCoord
  /** 施工进度（游戏秒） */
  readonly progress: number
}

/** 建筑表里这一座的规格 */
export function specOf(kind: BuildingKind): BuildingSpec {
  return BUILDING_SPECS[kind]
}

/** 这一座的建造费用（小菜单用） */
export function buildCostOf(
  kind: BuildingKind,
): Readonly<Partial<Record<ResourceKind, number>>> {
  return specOf(kind).cost
}

/** 这一格上的建筑（在建 / 成形都算） */
export function buildingAt(
  buildings: readonly Building[],
  coord: TileCoord,
): Building | undefined {
  return buildings.find((building) => sameCoord(building.coord, coord))
}

/** 成形的某一种 */
export function builtOf(
  buildings: readonly Building[],
  kind: BuildingKind,
): readonly Building[] {
  return buildings.filter(
    (building) => building.kind === kind && building.progress >= specOf(kind).stageGameSeconds,
  )
}

/** 床位 = 人口上限：营地一顶帐篷住满（开局人数）+ 每座成形的居所几张床 */
export function housingOf(buildings: readonly Building[]): number {
  return builtOf(buildings, 'home').length * specOf('home').beds + VILLAGER_COUNT
}

/** 放下点 = 营地 + 成形的仓库 */
export function dropPointsOf(
  camp: TileCoord,
  buildings: readonly Building[],
): readonly TileCoord[] {
  return [camp, ...builtOf(buildings, 'warehouse').map((building) => building.coord)]
}

/** 采集锚点：营地覆盖三种，工位建筑各扩自己那一种 */
export function workAnchorsOf(
  camp: TileCoord,
  buildings: readonly Building[],
): Readonly<Record<GatherResource, readonly TileCoord[]>> {
  const anchors = (kind: BuildingKind): readonly TileCoord[] => [
    camp,
    ...builtOf(buildings, kind).map((building) => building.coord),
  ]
  return {
    wood: anchors('wood-camp'),
    stone: anchors('stone-camp'),
    fish: anchors('fishery'),
  }
}

/** 付得起就扣掉交回新库存；差一口交回 `null` */
function payCost(
  stock: ResourceStock,
  cost: Readonly<Partial<Record<ResourceKind, number>>>,
): ResourceStock | null {
  let next = stock
  for (const kind of Object.keys(cost) as ResourceKind[]) {
    const amount = cost[kind] ?? 0
    if (next[kind] < amount) return null
    next = { ...next, [kind]: next[kind] - amount }
  }
  return next
}

/** 这一格能不能盖：空地、没水、没占着（营地与在建 / 成形的都算占） */
export function canBuild(
  tiles: TileMap,
  buildings: readonly Building[],
  camp: TileCoord,
  coord: TileCoord,
): boolean {
  const tile = tiles.get(coord)
  if (tile === undefined || !tile.inside) return false
  if (isWaterTerrain(tile.terrain)) return false
  if (tile.element !== undefined) return false
  if (sameCoord(camp, coord)) return false
  return buildingAt(buildings, coord) === undefined
}

/**
 * 这一座的人从哪一格进出（铺路从这格接出去）：渔场立在水上，用旁边的一格陆地；
 * 别的建筑与营地就是自己。六邻里先挑能站人的空地（林子 / 石滩站不进去），
 * 都站不住才退到任意陆地；并列按 row、col，同一张图每次算到同一格。
 */
export function accessTileOf(
  coord: TileCoord,
  kind: BuildingKind | null,
  tiles: TileMap,
): TileCoord {
  if (kind !== 'fishery') return coord
  let picked: TileCoord | null = null
  let pickedOpen = false
  for (const next of neighbors(coord.col, coord.row)) {
    const tile = tiles.get(next)
    if (tile === undefined || !tile.inside || isWaterTerrain(tile.terrain)) continue
    const open = isWalkable(tile)
    const better =
      picked === null ||
      (open && !pickedOpen) ||
      (open === pickedOpen &&
        (next.row < picked.row || (next.row === picked.row && next.col < picked.col)))
    if (!better) continue
    picked = next
    pickedOpen = open
  }
  return picked ?? coord
}

/**
 * 开工：验格、验料，扣料起一座进度 0 的在建。
 * 建不了 / 料不够交回 `null`。
 */
export function startBuilding(
  tiles: TileMap,
  buildings: readonly Building[],
  camp: TileCoord,
  kind: BuildingKind,
  coord: TileCoord,
  stock: ResourceStock,
): { readonly buildings: readonly Building[]; readonly stock: ResourceStock } | null {
  if (!canBuild(tiles, buildings, camp, coord)) return null
  const paid = payCost(stock, specOf(kind).cost)
  if (paid === null) return null
  return { buildings: [...buildings, { kind, coord, progress: 0 }], stock: paid }
}

/** 推一段施工进度的结果：变了的建筑表 + 这一段里成形的 */
export interface BuildingsStepped {
  readonly buildings: readonly Building[]
  readonly completed: readonly Building[]
}

/** 施工按游戏秒全天走：推满工期的这座成形，交进 `completed` */
export function stepBuildings(
  buildings: readonly Building[],
  from: number,
  to: number,
): BuildingsStepped {
  const elapsed = Math.max(0, to - from)
  if (elapsed === 0) return { buildings, completed: [] }
  const completed: Building[] = []
  const next = buildings.map((building) => {
    const stage = specOf(building.kind).stageGameSeconds
    if (building.progress >= stage) return building
    const progress = Math.min(building.progress + elapsed, stage)
    if (progress >= stage) completed.push({ ...building, progress })
    return { ...building, progress }
  })
  return {
    buildings: next.every((item, index) => item === buildings[index]) ? buildings : next,
    completed,
  }
}
