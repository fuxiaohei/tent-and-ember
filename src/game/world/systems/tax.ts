/**
 * 科技与税收：买下 Taxation 扣一次金币，之后每天 12:00 按人口把税收放进营地。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import { DAY_GAME_SECONDS, TECH_SPECS } from '@src/game/core/balance'
import { spendResources } from '@src/game/core/resources'
import { taxCoinsOf, taxGateAt } from '@src/game/core/tax'
import { HostInput, Storage, Tax, Time, Villagers } from '@src/game/world/schema'

/**
 * 买科技：本版只认 Taxation，已经买过 / 金币不够都当没点。
 * 起点取最近的 12:00 —— 当天正午前买，当天就能收到第一笔。
 */
export const buyTech = System(
  'Game/BuyTech',
  {
    resources: {
      time: readResource(Time),
      storage: writeResource(Storage),
      tax: writeResource(Tax),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const id = services.input.buyTech
    services.input.buyTech = undefined
    if (id !== 'tax') return
    if (resources.tax.get() !== null) return
    const cost = TECH_SPECS.find((spec) => spec.id === 'tax')?.cost
    if (cost === undefined) return
    const store = resources.storage.get()
    const paid = spendResources(
      [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)],
      cost,
    )
    if (paid === null) return
    resources.storage.set({
      ...store,
      camp: paid[0]!,
      warehouses: store.warehouses.map((warehouse, index) => ({
        ...warehouse,
        stock: paid[index + 1]!,
      })),
    })
    resources.tax.set({ lastTaxAt: taxGateAt(resources.time.get().seconds) })
  },
)

/**
 * 收税：每跨过一个 12:00 按当期人口结算一天，跨过好几天就累加几天。
 * 人数不足 5 人时当天为 0，结算点照样推进。
 */
export const settleTax = System(
  'Game/SettleTax',
  {
    resources: {
      time: readResource(Time),
      villagers: readResource(Villagers),
      storage: writeResource(Storage),
      tax: writeResource(Tax),
    },
  },
  ({ resources }) => {
    const state = resources.tax.get()
    if (state === null) return
    const dueEnd = taxGateAt(resources.time.get().seconds)
    if (dueEnd <= state.lastTaxAt) return
    const coinsPerDay = taxCoinsOf(resources.villagers.get().length)
    let lastTaxAt = state.lastTaxAt
    let coins = 0
    for (let at = state.lastTaxAt + DAY_GAME_SECONDS; at <= dueEnd; at += DAY_GAME_SECONDS) {
      coins += coinsPerDay
      lastTaxAt = at
    }
    resources.tax.set({ lastTaxAt })
    if (coins <= 0) return
    const store = resources.storage.get()
    resources.storage.set({
      ...store,
      camp: { ...store.camp, coin: store.camp.coin + coins },
    })
  },
)
