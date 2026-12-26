/**
 * 石堆分布：地形 → 这一格摆几块石头、摆在哪。
 *
 *   rocky   岩床片心，一小堆（1 块居中 / 2 块左右错开 / 3~4 块围成小堆）
 *   gravel  砾石边，一两块散着放 —— 每格几块见 `core/balance.ts`
 *   其余    不摆
 *
 * 比例与摆法沿用 little-hometown `core/terrain/rocks.ts` 的 `many` / `few`。
 * 只产出数据，不依赖 three / DOM；每格一条独立随机流，同一 seed 永远同一堆石头。
 */
import { ROCKS_PER_TILE, STONE_PER_ROCK } from '@src/game/core/balance'
import { clamp } from '@src/game/core/math'
import { hash2, hashUnit, mixSeed, mulberry32 } from '@src/game/core/random'
import { tileCenter, type TileCoord } from '@src/game/core/hex/coords'
import type { TerrainMap } from '@src/game/core/hex/terrain'

/** 石头色阶数量（0 深 → 3 浅），与渲染层 `ROCK_COLORS` 的长度一一对应 */
export const ROCK_TIER_COUNT = 4

/** 一块石头的缩放区间（hex 外接圆半径是 1，别让石头顶出格子） */
export const SCALE_MIN = 0.45
export const SCALE_SPREAD = 0.1

/** 围堆半径：1 块贴格心、2 块左右错开、3~4 块围一圈 */
export const RING = { single: 0.02, pair: 0.3, cluster: 0.44 } as const

/** 石头随机源自己的盐值：改它等于重摆一遍石头，不影响地形与树 */
export const ROCK_SALT = 0x9e3779b9
/** 色档的盐值：同一格里几块石头的深浅要错开 */
export const ROCK_TIER_SALT = 0x7f4a7c15
/** 每块石头的石头量盐值：按 seed 与格子 / 序号定值，不进摆位的随机流 */
export const STONE_SALT = 0x2b6e4f19

/** 一块石头：世界坐标 + 表现参数 */
export interface RockPlacement extends TileCoord {
  readonly x: number
  readonly z: number
  readonly scale: number
  /** 朝向：每块石头随机转一个角度，整片石滩不会是同一个模子 */
  readonly yaw: number
  /** 色阶 0（深）~ 3（浅） */
  readonly colorIndex: number
  /** 几何种子：轮廓扰动、平顶、脚边碎石都从它长出来 */
  readonly variant: number
  /** 这块石头的石头量（`STONE_PER_ROCK` 闭区间） */
  readonly stone: number
}

/** 一块石头的石头量：只看 seed 与格子 / 序号，[下限, 上限] 闭区间 */
function stoneOf(seed: number, tile: TileCoord, index: number): number {
  const [min, max] = STONE_PER_ROCK
  return min + Math.floor(hashUnit(mixSeed(seed, tile.col, tile.row, index), STONE_SALT) * (max - min + 1))
}

/**
 * 按地形摆石头：岩床密（2~4 块成一堆）、砾石边稀（1~2 块散着放）。
 *
 * 位置、缩放、朝向、色档都吃同一条按格播种的随机流，
 * 所以同 seed 完全可复现，换一格换一堆。
 */
export function buildRocks(terrain: TerrainMap, seed: number): RockPlacement[] {
  const rocks: RockPlacement[] = []

  for (const tile of terrain.tiles) {
    const range = ROCKS_PER_TILE[tile.terrain]
    if (range === undefined) continue

    const rng = mulberry32(mixSeed(seed, ROCK_SALT, tile.col, tile.row))
    const count = range[0] + Math.floor(rng() * (range[1] - range[0] + 1))
    const center = tileCenter(tile.col, tile.row)
    const ring = count === 1 ? RING.single : count === 2 ? RING.pair : RING.cluster
    const tier = Math.round(hash2(tile.col, tile.row, seed ^ ROCK_TIER_SALT) * (ROCK_TIER_COUNT - 1))

    for (let index = 0; index < count; index++) {
      // 单块随便摆；多块沿一圈均匀铺开，再加一点角度抖动，免得整齐得像摆盘
      const angle =
        count === 1 ? rng() * Math.PI * 2 : (index / count) * Math.PI * 2 + (rng() - 0.5) * 0.65
      const distance = ring * (0.8 + rng() * 0.35)
      const shift = Math.floor((rng() - 0.5) * 2.2)
      rocks.push({
        col: tile.col,
        row: tile.row,
        x: center.x + Math.cos(angle) * distance,
        z: center.z + Math.sin(angle) * distance,
        scale: SCALE_MIN + rng() * SCALE_SPREAD,
        yaw: rng() * Math.PI * 2,
        // 色档偏亮一档：下限 1，不用最深的 0（深浅仍错开，但整体靠近素材样张的浅灰蓝）
        colorIndex: clamp(tier + shift, 1, ROCK_TIER_COUNT - 1),
        variant: Math.floor(rng() * 0x7fffffff),
        stone: stoneOf(seed, tile, index),
      })
    }
  }

  return rocks
}
