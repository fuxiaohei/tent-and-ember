/**
 * 交易：商队来访开的卖单 —— 一次开 `TRADE_OFFER_COUNT` 种（池子不够就全开，
 * 池子大了就 n 选 6），每种带整步与估价。清单与价都按「地图种子 + 年份」摇，
 * 同一趟不变，年年可以不同；成交在 `world/systems/trade.ts`，这里只出清单与算法。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  DAILY_OUTPUT,
  ORDER_COUNT,
  ORDER_DAYS_MAX,
  ORDER_DAYS_MIN,
  ORDER_PRICE_RATE,
  TRADE_BUY_MARKUP,
  TRADE_BUY_RATE,
  TRADE_OFFER_COUNT,
  type TradeSpec,
} from '@src/game/core/balance'
import {
  stageAt,
  type BuildSite,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import {
  BASIC_RESOURCE_KINDS,
  RESOURCE_KINDS,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import { fnv1a, hashUnit, mixSeed } from '@src/game/core/random'

/** 一行卖单：这一步多少单位、换多少金币 */
export interface TradeOffer {
  readonly kind: ResourceKind
  /** 一步多少单位 */
  readonly lot: number
  /** 一步换多少金币 */
  readonly price: number
}

/** 一单交易：每种资源卖几个整步（0 或不写 = 不卖） */
export interface TradeRequest {
  readonly lots: Readonly<Partial<Record<ResourceKind, number>>>
}

/**
 * 本次来访的可卖清单：从 `specs` 里按「种子 + 年份」摇 `TRADE_OFFER_COUNT` 种
 * （不够就全开），价在带内摇整数；同一年永远同一批，输出按资源栏顺序排。
 * `priceRate` 是加价乘数（赶集用，缺省 1）：乘完向上取整。
 */
export function tradeOfferOf(
  specs: readonly TradeSpec[],
  seed: number,
  year: number,
  priceRate = 1,
): readonly TradeOffer[] {
  const count = Math.min(TRADE_OFFER_COUNT, specs.length)
  return specs
    .map((spec) => ({ spec, rank: hashUnit(mixSeed(seed, year), fnv1a(`trade:${spec.kind}`)) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, count)
    .map(({ spec }) => {
      const unit = hashUnit(mixSeed(seed, year), fnv1a(`price:${spec.kind}`))
      return {
        kind: spec.kind,
        lot: spec.lot,
        price: Math.ceil(
          (spec.band[0] + Math.floor(unit * (spec.band[1] - spec.band[0] + 1))) * priceRate,
        ),
      }
    })
    .sort((a, b) => RESOURCE_KINDS.indexOf(a.kind) - RESOURCE_KINDS.indexOf(b.kind))
}

/** 每行卖单按当前库存能凑出几个整步（余数不算），与清单同序 */
export function tradableLotsOf(
  offer: readonly TradeOffer[],
  stock: ResourceStock,
): readonly number[] {
  return offer.map((item) => Math.floor(stock[item.kind] / item.lot))
}

/** 一行买入单：一步多少单位、一步多少金币 */
export interface BuyOffer {
  readonly kind: ResourceKind
  readonly lot: number
  readonly price: number
}

/**
 * 买入清单：四种基本货各一行，一步的量与卖单同，价 = 卖价上限 ×
 * `TRADE_BUY_RATE` + `TRADE_BUY_MARKUP`，一次来访不变。
 */
export function buyOfferOf(specs: readonly TradeSpec[]): readonly BuyOffer[] {
  return BASIC_RESOURCE_KINDS.flatMap((kind) => {
    const spec = specs.find((item) => item.kind === kind)
    return spec === undefined
      ? []
      : [{ kind, lot: spec.lot, price: spec.band[1] * TRADE_BUY_RATE + TRADE_BUY_MARKUP }]
  })
}

/** 订单要的一项货：哪种、要多少单位（恒是步长的整数倍） */
export interface OrderItem {
  readonly kind: ResourceKind
  readonly units: number
}

/** 一张订单：一组货的一口价收购单 —— 一次给足整组才交割 */
export interface TradeOrder {
  readonly items: readonly OrderItem[]
  readonly coins: number
}

/** 产得出这种货的建筑：订单进池判定用 */
const ORDER_PRODUCERS: Readonly<Partial<Record<ResourceKind, readonly PlaceableBuilding[]>>> = {
  wood: ['lumber-camp', 'timber-camp'],
  stone: ['quarry'],
  food: ['plantation'],
  fish: ['fishery'],
  plank: ['sawmill'],
  'smoked-fish': ['smokehouse'],
}

/** 进池的货：产得出（有对应产线，只数建成的）或仓里有货 —— 产不出又没货的是死单 */
export function orderPoolOf(
  specs: readonly TradeSpec[],
  sites: readonly BuildSite[],
  stock: ResourceStock,
  now: number,
): readonly ResourceKind[] {
  return specs
    .filter((spec) => {
      const producers = ORDER_PRODUCERS[spec.kind] ?? []
      const built = sites.some(
        (site) => producers.includes(site.building) && stageAt(site, now) === 'finished',
      )
      return built || stock[spec.kind] > 0
    })
    .map((spec) => spec.kind)
}

/**
 * 到场摇订单：池里按「种子 + 年份」排序取前几项、两两成一张组合单（最多 `ORDER_COUNT` 张）；
 * 每项的量 = 日产 × 8~15 天折整步，一口价 = 各项按卖价上限 × `ORDER_PRICE_RATE` 合计。
 * 同种子同池同结果；池不足两种不成单。
 */
export function tradeOrdersOf(
  pool: readonly ResourceKind[],
  specs: readonly TradeSpec[],
  seed: number,
  year: number,
): readonly TradeOrder[] {
  const ranked = pool
    .map((kind) => ({ kind, rank: hashUnit(mixSeed(seed, year), fnv1a(`order:${kind}`)) }))
    .sort((a, b) => a.rank - b.rank)
  const orders: TradeOrder[] = []
  for (let index = 0; index + 1 < ranked.length && orders.length < ORDER_COUNT; index += 2) {
    const items: OrderItem[] = []
    let coins = 0
    for (const { kind } of ranked.slice(index, index + 2)) {
      const spec = specs.find((item) => item.kind === kind)!
      const unit = hashUnit(mixSeed(seed, year), fnv1a(`order-days:${kind}`))
      const days = ORDER_DAYS_MIN + Math.floor(unit * (ORDER_DAYS_MAX - ORDER_DAYS_MIN + 1))
      const steps = Math.max(1, Math.round((DAILY_OUTPUT[kind] * days) / spec.lot))
      items.push({ kind, units: steps * spec.lot })
      coins += steps * spec.band[1] * ORDER_PRICE_RATE
    }
    orders.push({ items, coins: Math.round(coins) })
  }
  return orders
}

/** 一行卖单的量价（订单结算的输入） */
export interface OrderSaleLine {
  readonly kind: ResourceKind
  readonly lots: number
  readonly lot: number
  readonly price: number
}

/**
 * 订单结算：一次卖出把整组每一项都给足才交割 —— 篮内部分按一口价、超出与篮外按当次价；
 * 给不足就全按当次价（普通交易照旧）。`order` 为 null（没单 / 已交割）时全按当次价。
 */
export function orderSaleOf(
  order: TradeOrder | null,
  sales: readonly OrderSaleLine[],
): { readonly coins: number; readonly filled: boolean } {
  const market = sales.reduce((sum, sale) => sum + sale.lots * sale.price, 0)
  if (order === null) return { coins: market, filled: false }
  for (const item of order.items) {
    const sale = sales.find((line) => line.kind === item.kind)
    if (sale === undefined || sale.lots * sale.lot < item.units) {
      return { coins: market, filled: false }
    }
  }
  let coins = market
  for (const sale of sales) {
    const item = order.items.find((entry) => entry.kind === sale.kind)
    if (item !== undefined) coins -= (item.units / sale.lot) * sale.price
  }
  return { coins: coins + order.coins, filled: true }
}
