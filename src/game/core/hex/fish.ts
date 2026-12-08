/**
 * 鱼：水上格的储量与恢复。
 *
 *   lake    100~200
 *   deeplake 200~400（翻两倍）
 *
 * cap 按 seed 与坐标定值；恢复每 2 游戏小时 +1 到 cap，由世界的 `Game/FishRecovery`
 * 系统调 `recoverFish` 推进。只产出数据，不依赖 three / DOM。
 */
import { FISH_PER_TILE, FISH_RECOVER_GAME_SECONDS } from '@src/game/core/balance'
import { hashUnit, mixSeed } from '@src/game/core/random'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import type { TerrainMap } from '@src/game/core/hex/terrain'

/** 鱼上限的盐值：按 seed 与坐标定值，不进别的随机流 */
export const FISH_SALT = 0x3f5a2c91

/** 一格鱼 */
export interface FishStock {
  /** 上限：开局的随机值 */
  readonly cap: number
  /** 现值：消耗会写低，恢复向 cap 回补 */
  readonly current: number
  /** current 的记账起点（游戏秒）：消耗写入时落时刻，恢复后按整段推进 */
  readonly since: number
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
    stocks.set(tileKey(tile), { cap, current: cap, since: 0 })
  }
  return stocks
}

/** 捞空一格：现值写 0，恢复从这一刻重新起算；这一格本来就没鱼时交回同一个对象 */
export function emptiedFish(
  stocks: ReadonlyMap<string, FishStock>,
  coord: TileCoord,
  nowSeconds: number,
): ReadonlyMap<string, FishStock> {
  const key = tileKey(coord)
  const stock = stocks.get(key)
  if (stock === undefined || stock.current === 0) return stocks
  const next = new Map(stocks)
  next.set(key, { cap: stock.cap, current: 0, since: nowSeconds })
  return next
}

/**
 * 恢复一轮：每格低于 cap 的补 `floor((now - since) / 步长)` 点、since 推进整段数、
 * 到 cap 封顶。步长 = 2 游戏小时 / `rate`（年景鱼恢复倍率，缺省 1）。
 * 一轮没变化就原样交回（引用不变 = 系统不写资源）。
 */
export function recoverFish(
  stocks: ReadonlyMap<string, FishStock>,
  nowSeconds: number,
  rate = 1,
): ReadonlyMap<string, FishStock> {
  const stepSeconds = FISH_RECOVER_GAME_SECONDS / rate
  let next: Map<string, FishStock> | null = null
  for (const [key, stock] of stocks) {
    if (stock.current >= stock.cap) continue
    const steps = Math.floor((nowSeconds - stock.since) / stepSeconds)
    if (steps <= 0) continue
    next ??= new Map(stocks)
    next.set(key, {
      cap: stock.cap,
      current: Math.min(stock.cap, stock.current + steps),
      since: stock.since + steps * stepSeconds,
    })
  }
  return next ?? stocks
}
