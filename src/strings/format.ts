/**
 * 与语种无关的读数格式：数字、单位符号与补零规则不随语言变，两份字典共用。
 */

/** 三角形读数的进位单位，从小到大排列 */
const TRIANGLE_UNITS = [
  { size: 1e3, suffix: 'K' },
  { size: 1e6, suffix: 'M' },
  { size: 1e9, suffix: 'B' },
]

/** 变动量的写法：正数带 +，负数自带 - */
export const signedDelta = (delta: number): string => (delta > 0 ? `+${delta}` : `${delta}`)

/** 缩放读数，如 "1.0×" */
export const zoomValue = (value: number): string => `${value.toFixed(1)}×`

/** 倍率读数，如 "2×" */
export const speedValue = (value: number): string => `${value}×`

/** FPS 读数，如 "60"；统计未就绪时是 "--" */
export const fpsValue = (value?: number): string =>
  value === undefined ? '--' : `${Math.round(value)}`

/** 三角形读数：K / M / B 保留一位小数，如 "98.1K"；未就绪 "--" */
export function triangleValue(value?: number): string {
  if (value === undefined) return '--'
  if (value < TRIANGLE_UNITS[0]!.size) return `${Math.round(value)}`
  const scaled = (size: number): number => Number((value / size).toFixed(1))
  // 读得出的最大单位
  let index = TRIANGLE_UNITS.length - 1
  while (TRIANGLE_UNITS[index]!.size > value) index--
  // 999_999 舍入后会读成 "1000.0K"，进位到更大单位
  if (index + 1 < TRIANGLE_UNITS.length && scaled(TRIANGLE_UNITS[index]!.size) >= 1000) {
    index++
  }
  const unit = TRIANGLE_UNITS[index]!
  return `${scaled(unit.size).toFixed(1)}${unit.suffix}`
}

/** 计数读数，如 "1,234"；统计未就绪时是 "--" */
export const countValue = (value?: number): string =>
  value === undefined ? '--' : value.toLocaleString('en-US')

/** 时钟读数，如 "11:10"；时与分都补零到两位 */
export const clockValue = (hours: number, minutes: number): string =>
  `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`

/** 成长读数，如 "45%" */
export const growthValue = (percent: number): string => `${percent}%`

/** 库存读值，如 "12/100" */
export const inventoryValue = (stored: number, capacity: number): string => `${stored}/${capacity}`

/** 产速读值，如 "石头 0.17/h"：两位小数、末尾 0 省掉 */
export const rateValue = (name: string, perHour: number): string =>
  `${name} ${Math.round(perHour * 100) / 100}/h`

/** 建筑名带编号，如 "Residence #2"；唯一建筑不带编号，原样交回 */
export const buildingValue = (name: string, serial?: number): string =>
  serial === undefined ? name : `${name} #${serial}`
