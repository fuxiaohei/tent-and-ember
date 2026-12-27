/**
 * 镇上库存：木头 / 石头 / 鱼 / 木板 / 布 / 金币 / 黏土 / 铁 的存量。
 * 格上未采的读数在 `core/hex/props.ts`，两层各记各的数，不合并。
 * 只产出数据，不依赖 three / DOM。
 */
import { DEFAULT_STOCK } from '@src/game/core/balance'

/** 本地采集：开局就有产出 */
export const BASIC_RESOURCE_KINDS = ['wood', 'stone', 'fish'] as const

/** 加工与钱 */
export const GOODS_RESOURCE_KINDS = ['plank', 'cloth', 'coin'] as const

/** 开矿原料：扩大环的矿点产出 */
export const RAW_RESOURCE_KINDS = ['clay', 'iron'] as const

/** 资源种类总表：存量与存档都按这个键走 */
export const RESOURCE_KINDS = [
  ...BASIC_RESOURCE_KINDS,
  ...GOODS_RESOURCE_KINDS,
  ...RAW_RESOURCE_KINDS,
] as const

export type ResourceKind = (typeof RESOURCE_KINDS)[number]

/** 可派工采集的资源 = 本地采集那三种 */
export type GatherResource = (typeof BASIC_RESOURCE_KINDS)[number]

/** 一份存量 */
export type ResourceStock = Readonly<Record<ResourceKind, number>>

/** 每种资源按同一规则取一份值，拼一张表 */
export function kindsTable<V>(fill: (kind: ResourceKind) => V): Readonly<Record<ResourceKind, V>> {
  return Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, fill(kind)] as const)) as Readonly<
    Record<ResourceKind, V>
  >
}

/** 空库存 */
export const EMPTY_RESOURCES: ResourceStock = kindsTable(() => 0)

/** 两份存量逐项相加 */
export function addStock(a: ResourceStock, b: ResourceStock): ResourceStock {
  return kindsTable((kind) => a[kind] + b[kind])
}

/**
 * `?stock=` → 一份存量：非负整数把每项都设成它（`0` 算合法），
 * 空串 / 负数 / 小数 / 其他字符 / 超出安全整数都回落 `DEFAULT_STOCK`。
 */
export function resourceStockOf(raw: string | null | undefined): ResourceStock {
  const override = parseResource(raw)
  return override === null ? DEFAULT_STOCK : kindsTable(() => override)
}

function parseResource(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null
  const value = Number(raw)
  return Number.isSafeInteger(value) ? value : null
}
