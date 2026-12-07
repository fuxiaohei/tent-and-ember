/**
 * 交易：商队在场时把整单资源一次换成金币。
 * 清单与价目按「种子 + 年份」现摇（`core/trade.ts`）；扣货先营地后仓库，金币进营地 ——
 * 价永远比一步的量小，换完仓只会更空。不合法的单（商队不在场 / 余数 / 清单外 / 全零）当没点。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import { caravanVisitAt } from '@src/game/core/caravan'
import { TRADE_SPECS } from '@src/game/core/balance'
import { marketRateAt } from '@src/game/core/gameTime'
import { tradeOfferOf } from '@src/game/core/trade'
import type { ResourceCost } from '@src/game/core/resources'
import { spendResources } from '@src/game/core/resources'
import {
  Caravan,
  Chronicle,
  Grid,
  HostInput,
  Storage,
  Time,
} from '@src/game/world/schema'

export const tradeResources = System(
  'Game/TradeResources',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      caravan: readResource(Caravan),
      storage: writeResource(Storage),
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
    let coins = 0
    for (const item of offer) {
      const lots = request.lots[item.kind] ?? 0
      if (!Number.isInteger(lots) || lots < 0) return
      if (lots === 0) continue
      costs.push({ kind: item.kind, amount: lots * item.lot })
      coins += lots * item.price
    }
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
    resources.chronicle.set({ ...chronicle, trades: chronicle.trades + 1 })
  },
)
