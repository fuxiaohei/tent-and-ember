/**
 * 资源：木头 / 石头 / 食物 / 鱼 的存量与趋势。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { DEFAULT_RESOURCES } from '@src/game/core/balance'

/** 资源种类，资源栏按这个顺序排 */
export const RESOURCE_KINDS = ['wood', 'stone', 'food', 'fish'] as const

export type ResourceKind = (typeof RESOURCE_KINDS)[number]

/** 一份存量 */
export type ResourceStock = Readonly<Record<ResourceKind, number>>

/** 趋势方向 */
export type ResourceTrend = 'up' | 'down' | 'flat'

/**
 * 趋势：按「1 游戏小时前 → 现在」的差值判方向，差值 0 是平。
 * 资源还没有实际变化，两份传同一个值就是全平。
 */
export function trendOf(before: number, after: number): ResourceTrend {
  if (after > before) return 'up'
  if (after < before) return 'down'
  return 'flat'
}

/**
 * `?resource=` → 一份存量：非负整数把四项都设成它（`0` 算合法），
 * 空串 / 负数 / 小数 / 其他字符 / 超出安全整数都回落默认表。
 */
export function resourceStockOf(raw: string | null | undefined): ResourceStock {
  const override = parseResource(raw)
  return override === null
    ? DEFAULT_RESOURCES
    : { wood: override, stone: override, food: override, fish: override }
}

function parseResource(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null
  const value = Number(raw)
  return Number.isSafeInteger(value) ? value : null
}

/** 千进档：K / M / G / T / P，P 收尾 —— 安全整数范围内不会溢出 */
const FORMAT_UNITS = ['K', 'M', 'G', 'T', 'P'] as const

/**
 * 资源数值文本：最多 4 个字符加一个小数点（5 个字符）。
 * `≤ 1000` 原样；`> 1000` 按千进档、小数点前 1–3 位、不足补零（`1200` → `1.20K`）；
 * 四舍五入后整数部分满 1000 就换下一档（`999999` → `1.00M`）。
 */
export function formatResource(value: number): string {
  if (value <= 1000) return String(value)
  let scaled = value / 1000
  let index = 0
  while (scaled >= 1000 && index < FORMAT_UNITS.length - 1) {
    scaled /= 1000
    index += 1
  }
  let text = scaled.toFixed(2)
  if (text.length > 4) text = scaled.toFixed(1)
  if (text.length > 4) text = scaled.toFixed(0)
  if (text === '1000' && index < FORMAT_UNITS.length - 1) {
    text = '1.00'
    index += 1
  }
  return `${text}${FORMAT_UNITS[index]}`
}
