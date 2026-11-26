/**
 * 地图上的活物：树与石头的位置。
 *
 * 开局与地形一起生成一次，世界与场景吃同一份；渲染层不做随机。
 */
import type { RockPlacement } from '@src/game/core/hex/rocks'
import { buildRocks } from '@src/game/core/hex/rocks'
import type { TerrainMap } from '@src/game/core/hex/terrain'
import { buildCovers, buildTrees, type TreeCover, type TreePlacement } from '@src/game/core/hex/trees'

export interface MapProps {
  readonly trees: readonly TreePlacement[]
  readonly rocks: readonly RockPlacement[]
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
  }
}
