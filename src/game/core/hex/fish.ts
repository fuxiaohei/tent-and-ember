/**
 * 鱼：水上格的储量。
 *
 *   lake / deeplake 各一档上限区间，见 `core/balance.ts` 的 `FISH_PER_TILE`
 *
 * cap 按 seed 与坐标定值。只产出数据，不依赖 three / DOM。
 */
import { FISH_PER_TILE } from '@src/game/core/balance'
import { hashUnit, mixSeed } from '@src/game/core/random'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { TerrainMap } from '@src/game/core/hex/terrain'

/** 鱼上限的盐值：按 seed 与坐标定值，不进别的随机流 */
export const FISH_SALT = 0x3f5a2c91

/** 一格鱼 */
export interface FishStock {
  /** 上限：开局的随机值 */
  readonly cap: number
  /** 现值：开局与 cap 相等 */
  readonly current: number
}

/** 开局鱼表：只收 lake / deeplake 的格子 */
export function buildFish(terrain: TerrainMap, seed: number): ReadonlyMap<string, FishStock> {
  const stocks = new Map<string, FishStock>()
  for (const tile of terrain.tiles) {
    const range = FISH_PER_TILE[tile.terrain]
    if (range === undefined) continue
    const cap =
      range[0] +
      Math.floor(hashUnit(mixSeed(seed, tile.col, tile.row), FISH_SALT) * (range[1] - range[0] + 1))
    stocks.set(tileKey(tile), { cap, current: cap })
  }
  return stocks
}

/**
 * 改一格的鱼存量，交回新表；`current` 夹在 0 与上限之间。
 * 值没变原样交回同一个对象。
 */
export function withFishCurrent(
  fish: ReadonlyMap<string, FishStock>,
  coord: TileCoord,
  current: number,
): ReadonlyMap<string, FishStock> {
  const stock = fish.get(tileKey(coord))
  if (stock === undefined) return fish
  const next = Math.max(0, Math.min(stock.cap, current))
  if (next === stock.current) return fish
  const map = new Map(fish)
  map.set(tileKey(coord), { cap: stock.cap, current: next })
  return map
}
