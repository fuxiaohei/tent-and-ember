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

/** 去掉某一格的石头：交回新的一份，树与别的格照旧；本来就没石头时交回同一个对象 */
export function withoutRocks(props: MapProps, coord: TileCoord): MapProps {
  const rocks = props.rocks.filter((rock) => !sameCoord(rock, coord))
  if (rocks.length === props.rocks.length) return props
  return { ...props, rocks }
}

/** 这一格的矿点：没有就是 `undefined` */
export function tileDepositOf(
  props: MapProps,
  coord: TileCoord,
): DepositPlacement | undefined {
  return (props.deposits ?? []).find((deposit) => sameCoord(deposit, coord))
}

/** 去掉某一格的矿点：交回新的一份，别的照旧；本来就没矿点时交回同一个对象 */
export function withoutDeposits(props: MapProps, coord: TileCoord): MapProps {
  const deposits = (props.deposits ?? []).filter((deposit) => !sameCoord(deposit, coord))
  if (deposits.length === (props.deposits?.length ?? 0)) return props
  return { ...props, deposits }
}

/**
 * 换掉某一格的树：先摘掉这一格原有的，再把新的接在后面。
 * 幼林长成时用 —— 树位由同一个种子函数生成，换完只是尺寸与木头变了。
 */
export function withTrees(
  props: MapProps,
  coord: TileCoord,
  trees: readonly TreePlacement[],
): MapProps {
  const rest = props.trees.filter((tree) => !sameCoord(tree, coord))
  if (trees.length === 0 && rest.length === props.trees.length) return props
  return { ...props, trees: [...rest, ...trees] }
}

/** 去掉某一格的树：交回新的一份，石头与别的格照旧；本来就没树时交回同一个对象 */
export function withoutTrees(props: MapProps, coord: TileCoord): MapProps {
  const trees = props.trees.filter((tree) => !sameCoord(tree, coord))
  if (trees.length === props.trees.length) return props
  return { ...props, trees }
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
