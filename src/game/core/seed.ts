/**
 * 地图种子：固定默认值 + `?seed=` 覆盖。
 *
 * - 缺省是固定常量 —— 打开页面永远是同一张图；
 * - `?seed=123` 直接用这个数字，`?seed=cove` 走 FNV-1a 哈希成数字。
 */
import { DEFAULT_MAP_SEED, isTerrainKind, type TerrainKind } from '@src/game/core/balance'
import { fnv1a } from '@src/game/core/random'

/** 缺省种子：固定值，保证「打开就是同一张图」 */
export const DEFAULT_SEED = DEFAULT_MAP_SEED

/**
 * query 参数 seed → 种子；不传 / 空串返回 null。
 * 纯数字按 32 位回绕后当种子（数值可原样回填复现），其他字符串走 FNV-1a 哈希。
 */
export function parseSeed(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  if (/^-?\d+$/.test(raw)) {
    const numeric = Number(raw)
    if (Number.isSafeInteger(numeric)) return numeric >>> 0
  }
  return fnv1a(raw)
}

/** query 参数 terrain → 地形档；不传 / 不认识返回 null */
export function parseTerrain(raw: string | null | undefined): TerrainKind | null {
  return raw !== null && raw !== undefined && isTerrainKind(raw) ? raw : null
}

/** 首页的地图种子：没给就用固定默认值 */
export function resolveSeed(raw: string | null | undefined): number {
  return parseSeed(raw) ?? DEFAULT_SEED
}
