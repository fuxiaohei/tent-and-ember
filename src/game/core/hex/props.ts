/**
 * 地图上的活物：树与石头的位置。
 *
 * 开局与地形一起生成一次，世界与场景吃同一份；渲染层不做随机。
 */
import type { DepositPlacement } from '@src/game/core/hex/deposits'
import type { RockPlacement } from '@src/game/core/hex/rocks'
import { buildRocks } from '@src/game/core/hex/rocks'
import { sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { FishStock } from '@src/game/core/hex/fish'
import type { TerrainMap } from '@src/game/core/hex/terrain'
import { buildCovers, buildTrees, type TreeCover, type TreePlacement } from '@src/game/core/hex/trees'

export interface MapProps {
  readonly trees: readonly TreePlacement[]
  readonly rocks: readonly RockPlacement[]
  /** 新土地矿点；主岛没有这一项 */
  readonly deposits?: readonly DepositPlacement[]
}

/**
 * 树按覆盖长，石头按地形摆；调用方已经算过覆盖时直接传进来，别算两遍。
 */
export function buildMapProps(
  terrain: TerrainMap,
  seed: number,
  covers: ReadonlyMap<string, TreeCover> = buildCovers(terrain, seed),
): MapProps {
  return {
    trees: buildTrees(terrain, seed, covers),
    rocks: buildRocks(terrain, seed),
    deposits: [],
  }
}

/** 一格的资源合计 */
export interface TileResources {
  readonly wood: number
  readonly stone: number
  /** 黏土 / 铁矿石矿点的余量；没矿点是 0 */
  readonly clay: number
  readonly iron: number
  /** 鱼的现值 / 上限；没鱼两项都是 0 */
  readonly fish: { readonly current: number; readonly cap: number }
}

/** 这一格的木头总量：所有树的 `wood` 相加 */
export function tileWoodOf(props: MapProps, coord: TileCoord): number {
  let wood = 0
  for (const tree of props.trees) if (sameCoord(tree, coord)) wood += tree.wood
  return wood
}

/** 这一格的石头总量：所有石头的 `stone` 相加 */
export function tileStoneOf(props: MapProps, coord: TileCoord): number {
  let stone = 0
  for (const rock of props.rocks) if (sameCoord(rock, coord)) stone += rock.stone
  return stone
}

/**
 * 采掉一格最前面 `count` 棵树（按摆放顺序），交回新表；
 * 一棵都没少原样交回同一个对象。
 */
export function withoutLeadingTrees(props: MapProps, coord: TileCoord, count: number): MapProps {
  let left = count
  const trees = props.trees.filter((tree) => {
    if (!sameCoord(tree, coord) || left <= 0) return true
    left--
    return false
  })
  return trees.length === props.trees.length ? props : { ...props, trees }
}

/** 同 `withoutLeadingTrees`，去石头 */
export function withoutLeadingRocks(props: MapProps, coord: TileCoord, count: number): MapProps {
  let left = count
  const rocks = props.rocks.filter((rock) => {
    if (!sameCoord(rock, coord) || left <= 0) return true
    left--
    return false
  })
  return rocks.length === props.rocks.length ? props : { ...props, rocks }
}

/** 这一格的资源合计：树出木头、石头出石头、矿点出黏土 / 铁矿石、水面格有鱼，没有就是 0 */
export function tileResourcesOf(
  props: MapProps,
  fish: ReadonlyMap<string, FishStock>,
  coord: TileCoord,
): TileResources {
  const stock = fish.get(tileKey(coord))
  let clay = 0
  let iron = 0
  for (const deposit of props.deposits ?? []) {
    if (!sameCoord(deposit, coord)) continue
    if (deposit.kind === 'clay') clay += deposit.amount
    else iron += deposit.amount
  }
  return {
    wood: tileWoodOf(props, coord),
    stone: tileStoneOf(props, coord),
    clay,
    iron,
    fish: { current: stock?.current ?? 0, cap: stock?.cap ?? 0 },
  }
}
