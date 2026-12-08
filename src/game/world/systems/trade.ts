/**
 * 交易：商队在场时把整单资源一次换成金币。
 * 清单与价目按「种子 + 年份」现摇（`core/trade.ts`）；扣货先营地后仓库，金币进营地 ——
 * 价永远比一步的量小，换完仓只会更空。不合法的单（商队不在场 / 余数 / 清单外 / 全零）当没点。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import { caravanVisitAt } from '@src/game/core/caravan'
import { ORDER_XP, TRADE_SPECS } from '@src/game/core/balance'
import { isCampBuilding, storageCapacityOf } from '@src/game/core/construction'
import { grantExperience } from '@src/game/core/experience'
import { marketRateAt } from '@src/game/core/gameTime'
import { buyOfferOf, orderSaleOf, tradeOfferOf, type OrderSaleLine } from '@src/game/core/trade'
import type { ResourceCost } from '@src/game/core/resources'
import { spendResources, storageTotal, storeResource } from '@src/game/core/resources'
import {
  Caravan,
  Chronicle,
  Experience,
  Grid,
  HostInput,
  Orders,
  Sites,
  Storage,
  Tech,
  Time,
} from '@src/game/world/schema'

export const tradeResources = System(
  'Game/TradeResources',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      caravan: readResource(Caravan),
      sites: readResource(Sites),
      tech: readResource(Tech),
      storage: writeResource(Storage),
      orders: writeResource(Orders),
      experience: writeResource(Experience),
      chronicle: writeResource(Chronicle),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.trade
    services.input.trade = undefined
    if (request === undefined) return
    // 商队不在场（按钮锁着）不成交：与金币 bubble 同一段（歇脚 ~ 起身离开）
    const trip = resources.caravan.get()
    if (trip === null) return
    const visit = caravanVisitAt(resources.time.get().seconds, trip)
    if (visit === null || (visit.stage !== 'resting' && visit.stage !== 'camped')) return
    // 只认本次清单里的整步：清单外的键不看，非整数 / 负数当没点
    const seed = resources.grid.get().seed
    const offer = tradeOfferOf(
      TRADE_SPECS,
      seed,
      trip.year,
      marketRateAt(resources.time.get().seconds, seed),
    )
    const costs: ResourceCost[] = []
    const lines: OrderSaleLine[] = []
    for (const item of offer) {
      const lots = request.lots[item.kind] ?? 0
      if (!Number.isInteger(lots) || lots < 0) return
      if (lots === 0) continue
      costs.push({ kind: item.kind, amount: lots * item.lot })
      lines.push({ kind: item.kind, lots, lot: item.lot, price: item.price })
    }
    if (costs.length === 0) return
    // 订单交割：一次卖出把整组每一项都给足才交割（可同单交多张），篮内按一口价、超出与篮外按当次价；
    // 给不足就是普通交易，照市价卖
    const ordersState = resources.orders.get()
    const done = new Set(ordersState.done)
    const market = lines.reduce((sum, line) => sum + line.lots * line.price, 0)
    let coins = market
    const filled: number[] = []
    ordersState.orders.forEach((order, index) => {
      if (done.has(index)) return
      const sale = orderSaleOf(order, lines)
      if (!sale.filled) return
      coins += sale.coins - market
      filled.push(index)
    })
    if (costs.length === 0) return
    const store = resources.storage.get()
    const paid = spendResources(
      [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)],
      costs,
    )
    if (paid === null) return
    const camp = paid[0]!
    resources.storage.set({
      ...store,
      camp: { ...camp, coin: camp.coin + coins },
      warehouses: store.warehouses.map((warehouse, index) => ({
        ...warehouse,
        stock: paid[index + 1]!,
      })),
    })
    const chronicle = resources.chronicle.get()
    resources.orders.set({ ...ordersState, done: [...ordersState.done, ...filled] })
    resources.chronicle.set({
      ...chronicle,
      trades: chronicle.trades + 1,
      orders: chronicle.orders + filled.length,
    })
    // 交割的各发一笔经验：封顶就丢，toast 随经验变动队列走
    if (filled.length > 0) {
      let runtime = resources.experience.get()
      for (const index of filled) {
        runtime = grantExperience(runtime, resources.sites.get(), resources.tech.get(), {
          reason: 'order',
          amount: ORDER_XP,
          order: ordersState.orders[index]!.items.map((item) => item.kind),
        })
      }
      resources.experience.set(runtime)
    }
  },
)

/**
 * 买入：商队在场时用金币换整单基本货。价按「卖价上限 × 2 + 1」定死（`core/trade.ts`）；
 * 金币先营地后仓库扣，货按「营地 → 各仓库」放。金币不够 / 全城放不下整单都当没点，账不动。
 */
export const buyResources = System(
  'Game/BuyResources',
  {
    resources: {
      time: readResource(Time),
      caravan: readResource(Caravan),
      sites: readResource(Sites),
      storage: writeResource(Storage),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.buy
    services.input.buy = undefined
    if (request === undefined) return
    // 商队不在场不成交：与卖出同一段（歇脚 ~ 起身离开）
    const trip = resources.caravan.get()
    if (trip === null) return
    const visit = caravanVisitAt(resources.time.get().seconds, trip)
    if (visit === null || (visit.stage !== 'resting' && visit.stage !== 'camped')) return
    // 只认本次清单里的整步：清单外的键不看，非整数 / 负数当没点
    const goods: ResourceCost[] = []
    let coins = 0
    for (const item of buyOfferOf(TRADE_SPECS)) {
      const lots = request.lots[item.kind] ?? 0
      if (!Number.isInteger(lots) || lots < 0) return
      if (lots === 0) continue
      coins += lots * item.price
      goods.push({ kind: item.kind, amount: lots * item.lot })
    }
    if (goods.length === 0) return
    const store = resources.storage.get()
    const stocks = [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)]
    const campSite = resources.sites.get().find((site) => isCampBuilding(site.building))
    const capacities = [
      campSite === undefined ? 0 : (storageCapacityOf(campSite.building) ?? 0),
      ...store.warehouses.map(() => storageCapacityOf('warehouse') ?? 0),
    ]
    // 全城放不下整单就整单拒绝：不静默丢货
    const free = stocks.reduce(
      (sum, stock, index) => sum + Math.max(0, capacities[index]! - storageTotal(stock)),
      0,
    )
    if (goods.reduce((sum, item) => sum + item.amount, 0) > free) return
    const paid = spendResources(stocks, [{ kind: 'coin', amount: coins }])
    if (paid === null) return
    const dests = [...paid]
    for (const item of goods) {
      let left = item.amount
      for (let index = 0; index < dests.length && left > 0; index++) {
        const result = storeResource(dests[index]!, item.kind, left, capacities[index]!)
        dests[index] = result.stock
        left -= result.accepted
      }
    }
    resources.storage.set({
      ...store,
      camp: dests[0]!,
      warehouses: store.warehouses.map((warehouse, index) => ({
        ...warehouse,
        stock: dests[index + 1]!,
      })),
    })
  },
)
