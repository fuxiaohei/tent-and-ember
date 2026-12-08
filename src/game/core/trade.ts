/**
 * 交易：商队来访开的卖单 —— 一次开 `TRADE_OFFER_COUNT` 种（池子不够就全开，
 * 池子大了就 n 选 6），每种带整步与估价。清单与价都按「地图种子 + 年份」摇，
 * 同一趟不变，年年可以不同；成交在 `world/systems/trade.ts`，这里只出清单与算法。
 *
 * 只产出数据，不依赖 three / DOM。
 */
import {
  TRADE_BUY_MARKUP,
  TRADE_BUY_RATE,
  TRADE_OFFER_COUNT,
  type TradeSpec,
} from '@src/game/core/balance'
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
