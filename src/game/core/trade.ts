/**
 * 交易：商队来访开的卖单 —— 一次开 `TRADE_OFFER_COUNT` 种（池子不够就全开，
 * 池子大了就 n 选 6），每种带整步与估价。清单与价都按「地图种子 + 年份」摇，
 * 同一趟不变，年年可以不同；成交在 `world/systems/trade.ts`，这里只出清单与算法。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  DAILY_OUTPUT,
  ORDER_DAYS_MAX,
  ORDER_DAYS_MIN,
  ORDER_ITEM_MAX,
  ORDER_ITEM_MIN,
  ORDER_PRICE_RATE,
  TRADE_BUY_MARKUP,
  TRADE_BUY_RATE,
  TRADE_OFFER_COUNT,
  TRADE_SPECS,
  type TradeSpec,
} from '@src/game/core/balance'
import {
  stageAt,
  type BuildSite,
  type PlaceableBuilding,
} from '@src/game/core/construction'
import {
  AGE3_RESOURCE_KINDS,
  BASIC_RESOURCE_KINDS,
  RESOURCE_KINDS,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import { fnv1a, hashUnit, mixSeed } from '@src/game/core/random'

/** AGE IV 才进卖池的货：羊毛 / 布（AGE III 池保持 10 种） */
const AGE4_TRADE_KINDS: readonly ResourceKind[] = ['wool', 'cloth']

/**
 * 卖池按纪元分档：AGE3 起卖黏土 / 砖 / 金属 / 工具，AGE4 起再加羊毛 / 布（12 种），
 * 之前只有六种基础货。每次来访在池里摇 `TRADE_OFFER_COUNT` 种，同一年同一批、一年一换。
 */
export function tradePoolOf(age: number): readonly TradeSpec[] {
  if (age >= 4) return TRADE_SPECS
  if (age >= 3) return TRADE_SPECS.filter((spec) => !AGE4_TRADE_KINDS.includes(spec.kind))
  return TRADE_SPECS.filter((spec) => !AGE3_RESOURCE_KINDS.some((kind) => kind === spec.kind))
}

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
  stone: ['quarry', 'stone-yard'],
  food: ['plantation'],
  fish: ['fishery'],
  plank: ['sawmill'],
  'smoked-fish': ['smokehouse'],
  clay: ['clay-pit'],
  brick: ['brick-kiln'],
  metal: ['iron-mine'],
  tools: ['workshop'],
  wool: ['ranch'],
  cloth: ['loom'],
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
 * 到场摇单：一张组合单 —— 池里按「种子 + 年份」排序取前 2~3 项，
 * 每项的量 = 日产 × 8~15 天折整步，一口价 = 各项按卖价上限 × `ORDER_PRICE_RATE` 合计。
 * 同种子同池同结果；池不足 `ORDER_ITEM_MIN` 不成单。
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
  if (ranked.length < ORDER_ITEM_MIN) return []
  const size =
    ORDER_ITEM_MIN +
    Math.floor(hashUnit(mixSeed(seed, year), fnv1a('order-size')) * (ORDER_ITEM_MAX - ORDER_ITEM_MIN + 1))
  const items: OrderItem[] = []
  let coins = 0
  for (const { kind } of ranked.slice(0, Math.min(size, ranked.length))) {
    const spec = specs.find((item) => item.kind === kind)!
    const unit = hashUnit(mixSeed(seed, year), fnv1a(`order-days:${kind}`))
    const days = ORDER_DAYS_MIN + Math.floor(unit * (ORDER_DAYS_MAX - ORDER_DAYS_MIN + 1))
    const steps = Math.max(1, Math.round((DAILY_OUTPUT[kind] * days) / spec.lot))
    items.push({ kind, units: steps * spec.lot })
    coins += steps * spec.band[1] * ORDER_PRICE_RATE
  }
  return [{ items, coins: Math.round(coins) }]
}
