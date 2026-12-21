/**
 * 资源：木头 / 石头 / 食物 / 鱼 / 木板 / 熏鱼 / 黏土 / 砖 / 金属 / 工具 / 金币 的存量与趋势。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import { DEFAULT_RESOURCES } from '@src/game/core/balance'

/** 基础资源，资源卡第一行 */
export const BASIC_RESOURCE_KINDS = ['wood', 'stone', 'food', 'fish'] as const

/** 第二行资源（AGE I / II 都是这一行） */
export const AGE2_RESOURCE_KINDS = ['plank', 'smoked-fish', 'coin'] as const

/** AGE III 的产物资源：功能接入前恒 0；羊毛 / 布不进顶部资源栏（地块卡 / 仓库可读） */
export const AGE3_RESOURCE_KINDS = ['clay', 'brick', 'metal', 'tools', 'wool', 'cloth'] as const

/** AGE III 资源栏第二行：AGE II 那行挤进黏土与砖，金币挪去第三行 */
export const AGE3_ROW2_KINDS = ['plank', 'smoked-fish', 'clay', 'brick'] as const

/** AGE III 资源栏第三行：金属 / 工具 / 金币 */
export const AGE3_ROW3_KINDS = ['metal', 'tools', 'coin'] as const

/** 资源种类总表：存量 / 趋势 / 存档都按这个键走 */
export const RESOURCE_KINDS = [
  ...BASIC_RESOURCE_KINDS,
  ...AGE2_RESOURCE_KINDS,
  ...AGE3_RESOURCE_KINDS,
] as const

export type ResourceKind = (typeof RESOURCE_KINDS)[number]

/**
 * 资源卡的行：AGE I / II 统一两行（开局即 AGE II 口径），AGE III 三行。
 * 地块卡的货行跟着同一份分档走。
 */
export function resourceRowsOf(age: number): readonly (readonly ResourceKind[])[] {
  if (age >= 3) return [BASIC_RESOURCE_KINDS, AGE3_ROW2_KINDS, AGE3_ROW3_KINDS]
  return [BASIC_RESOURCE_KINDS, AGE2_RESOURCE_KINDS]
}

/** 资源卡左右分栏：左栏资源行（金币固定右栏，不进资源行）；AGE I/II 一行 3 个，AGE III 末行默认折叠 */
export function resourceCardRowsOf(age: number): {
  readonly rows: readonly (readonly ResourceKind[])[]
  readonly extra: readonly ResourceKind[]
} {
  const rows = resourceRowsOf(age).map((row) => row.filter((kind) => kind !== 'coin'))
  if (age >= 3) return { rows: rows.slice(0, -1), extra: rows[rows.length - 1]! }
  const kinds = rows.flat()
  return { rows: [kinds.slice(0, 3), kinds.slice(3)], extra: [] }
}

/** 占仓储容量的资源：金币是货币，不算仓储货物 */
export type StoredResourceKind = Exclude<ResourceKind, 'coin'>

/** 进仓储容量的资源（资源栏 / 趋势 / 存档仍用完整的 `RESOURCE_KINDS`） */
export const STORED_RESOURCE_KINDS: readonly StoredResourceKind[] = RESOURCE_KINDS.filter(
  (kind): kind is StoredResourceKind => kind !== 'coin',
)

/** 这一种资源是否占仓储容量 */
export function isStoredResourceKind(kind: ResourceKind): kind is StoredResourceKind {
  return kind !== 'coin'
}

/** 一份存量 */
export type ResourceStock = Readonly<Record<ResourceKind, number>>

/** 每种资源按同一规则取一份值，拼一张表 */
export function kindsTable<V>(fill: (kind: ResourceKind) => V): Readonly<Record<ResourceKind, V>> {
  return Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, fill(kind)] as const)) as Readonly<
    Record<ResourceKind, V>
  >
}

/** 空的仓储：新仓库从这里起步 */
export const EMPTY_RESOURCES: ResourceStock = kindsTable(() => 0)

/** 趋势方向 */
export type ResourceTrend = 'up' | 'down' | 'flat'

/** 全部资源的趋势方向表 */
export type TrendStates = Readonly<Record<ResourceKind, ResourceTrend>>

/** 全部资源的平趋势 */
export const FLAT_TRENDS: TrendStates = kindsTable(() => 'flat')

/** 净速率 → 趋势方向：≥ 死区算上升、≤ 负死区算下降，其余持平 */
export function trendFromRate(net: number, deadband: number): ResourceTrend {
  if (net >= deadband) return 'up'
  if (net <= -deadband) return 'down'
  return 'flat'
}

/**
 * `?resource=` → 一份存量：非负整数把每项都设成它（`0` 算合法），
 * 空串 / 负数 / 小数 / 其他字符 / 超出安全整数都回落默认表。
 */
export function resourceStockOf(raw: string | null | undefined): ResourceStock {
  const override = parseResource(raw)
  return override === null ? DEFAULT_RESOURCES : kindsTable(() => override)
}

function parseResource(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null
  const value = Number(raw)
  return Number.isSafeInteger(value) ? value : null
}

/** 仓储货物合计：只算占容量的资源（镇上仓储的容量按合计算，金币不算） */
export function storageTotal(stock: ResourceStock): number {
  return STORED_RESOURCE_KINDS.reduce((total, kind) => total + stock[kind], 0)
}

/** 两份存量逐项相加 */
export function addStock(a: ResourceStock, b: ResourceStock): ResourceStock {
  return kindsTable((kind) => a[kind] + b[kind])
}

/** 一份费用的一项：哪种资源、多少点 */
export interface ResourceCost {
  readonly kind: ResourceKind
  readonly amount: number
}

/** 加工配方：出 1 件产品吃哪些原料各几份 */
export interface ProcessRecipe {
  readonly output: ResourceKind
  readonly inputs: Readonly<Partial<Record<ResourceKind, number>>>
}

/** 这份库存够不够付这份费用 */
export function canAfford(stock: ResourceStock, cost: readonly ResourceCost[]): boolean {
  return cost.every((item) => stock[item.kind] >= item.amount)
}

/**
 * 从一组仓储里付一份费用：按传入顺序逐份扣，一项资源可以分在多处扣。
 * 合计不够就交回 `null`，输入的库存不动。
 */
export function spendResources(
  stocks: readonly ResourceStock[],
  cost: readonly ResourceCost[],
): readonly ResourceStock[] | null {
  if (cost.length === 0) return stocks
  const total = stocks.reduce((sum, stock) => addStock(sum, stock), EMPTY_RESOURCES)
  if (!canAfford(total, cost)) return null

  const left = cost.map((item) => ({ ...item }))
  return stocks.map((stock) => {
    let next: ResourceStock = stock
    for (const item of left) {
      if (item.amount <= 0) continue
      const take = Math.min(item.amount, next[item.kind])
      if (take <= 0) continue
      next = { ...next, [item.kind]: next[item.kind] - take }
      item.amount -= take
    }
    return next
  })
}

/** 放一份资源进仓储的结果：放进去多少，剩下多少被容量夹掉 */
export interface StoreResult {
  readonly stock: ResourceStock
  /** 真正放进去的量：`amount` 减去被容量夹掉的部分 */
  readonly accepted: number
}

/**
 * 往仓储里放一份资源：合计容不下就只放剩下的那点，`accepted` 交回真正放进去的量。
 * 一点都放不进去时交回同一份 `stock`（世界按引用判断要不要写回）。
 */
export function storeResource(
  stock: ResourceStock,
  kind: ResourceKind,
  amount: number,
  capacity: number,
): StoreResult {
  // 金币是货币，不走仓储货物入口
  if (!isStoredResourceKind(kind)) return { stock, accepted: 0 }
  if (!(amount > 0)) return { stock, accepted: 0 }
  const free = Math.max(0, capacity - storageTotal(stock))
  const accepted = Math.min(amount, free)
  if (!(accepted > 0)) return { stock, accepted: 0 }
  return { stock: { ...stock, [kind]: stock[kind] + accepted }, accepted }
}

/** 千进档：K / M / G / T / P，P 收尾 —— 安全整数范围内不会溢出 */
export const FORMAT_UNITS = ['K', 'M', 'G', 'T', 'P'] as const

/**
 * 资源数值文本：不超过 5 个字符。
 * `≤ 1000` 只显示整数（向下取整）；`> 1000` 按千进档、小数点前 1–3 位、不足补零
 * （`1200` → `1.20K`）；四舍五入后整数部分满 1000 就换下一档（`999999` → `1.00M`）。
 */
export function formatResource(value: number): string {
  if (value <= 1000) return String(Math.floor(value))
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
