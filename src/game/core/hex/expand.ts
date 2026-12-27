/**
 * 扩大机制：一张 48×60 大图按**居中窗口**分三档露出 —— 24×30 → 36×45 → 48×60。
 *
 * 每次扩大往外露一圈（第二档 +12 列 +15 行，第三档再来一圈到整图）；
 * 没露出的格盖在雾里（`render/sceneFog.ts`），扩大的时候这圈雾散开。
 */
import { localKey, type TileFrame } from '@src/game/core/hex/coords'
import { DEFAULT_MAP_SIZE, MAP_SIZES, globalFrameOf } from '@src/game/core/hex/mapSize'

/** 三档窗口：起始 / 扩一次 / 扩两次（整图） */
export const EXPAND_TIERS: readonly TileFrame[] = [
  MAP_SIZES.small,
  { cols: 36, rows: 45 },
  globalFrameOf(DEFAULT_MAP_SIZE),
]

/** 整图帧 = 最大档 */
export const MAX_FRAME: TileFrame = EXPAND_TIERS[EXPAND_TIERS.length - 1]!

/** 档数；`tier` 从 0 数起，最大是 `TIER_COUNT - 1` */
export const TIER_COUNT = EXPAND_TIERS.length

/** 最大档 */
export const MAX_TIER = TIER_COUNT - 1

/** 第 tier 档的居中窗口（帧内偏移：奇数差时上 / 左少分一格） */
export function tierFrame(tier: number): TileFrame & { readonly x: number; readonly y: number } {
  const frame = EXPAND_TIERS[Math.max(0, Math.min(MAX_TIER, tier))]!
  return {
    ...frame,
    x: Math.floor((MAX_FRAME.cols - frame.cols) / 2),
    y: Math.floor((MAX_FRAME.rows - frame.rows) / 2),
  }
}

/** 这一格在不在第 tier 档的窗口里 */
export function inTier(tier: number, col: number, row: number): boolean {
  const window = tierFrame(tier)
  return (
    col >= window.x &&
    col < window.x + window.cols &&
    row >= window.y &&
    row < window.y + window.rows
  )
}

/** 第 tier 档露出的格（整图帧内的局部键） */
export function tierCells(tier: number): Set<number> {
  const window = tierFrame(tier)
  const cells = new Set<number>()
  for (let row = window.y; row < window.y + window.rows; row++) {
    for (let col = window.x; col < window.x + window.cols; col++) {
      cells.add(localKey(MAX_FRAME, col, row))
    }
  }
  return cells
}

/** 第 tier 档新露出的那一圈（tier 0 = 起始窗，没有「上一档」就整窗） */
export function ringCells(tier: number): Set<number> {
  const cells = tierCells(tier)
  if (tier === 0) return cells
  for (const key of tierCells(tier - 1)) cells.delete(key)
  return cells
}

/** 还盖在雾里的格：整图里第 tier 档窗口之外的 */
export function foggedCells(tier: number): Set<number> {
  const revealed = tierCells(tier)
  const cells = new Set<number>()
  for (let row = 0; row < MAX_FRAME.rows; row++) {
    for (let col = 0; col < MAX_FRAME.cols; col++) {
      const key = localKey(MAX_FRAME, col, row)
      if (!revealed.has(key)) cells.add(key)
    }
  }
  return cells
}
