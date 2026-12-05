/**
 * 科技与税收：买下科技扣一次费用，之后每天 12:00 把税收放进营地。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import { DAY_GAME_SECONDS, TECH_SPECS } from '@src/game/core/balance'
import { spendResources } from '@src/game/core/resources'
import { taxCoinsOf, taxGateAt } from '@src/game/core/tax'
import { HostInput, Storage, Tech, Time, Villagers } from '@src/game/world/schema'

/**
 * 买科技：只认 `TECH_SPECS` 里 `buyable` 的卡，已经买过 / 付不起都当没点。
 * 买 Taxation 时把结算起点设成最近的 12:00 —— 当天正午前买，当天就能收到第一笔。
 */
export const buyTech = System(
  'Game/BuyTech',
  {
    resources: {
      time: readResource(Time),
      storage: writeResource(Storage),
      tech: writeResource(Tech),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const id = services.input.buyTech
    services.input.buyTech = undefined
    if (id === undefined) return
    const spec = TECH_SPECS.find((entry) => entry.id === id)
    if (spec === undefined || spec.buyable !== true) return
    const tech = resources.tech.get()
    const owned = tech?.owned ?? []
    if (owned.includes(id)) return
    const cost = spec.cost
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
    resources.tech.set({
      owned: [...owned, id],
      lastTaxAt: id === 'tax' ? taxGateAt(resources.time.get().seconds) : (tech?.lastTaxAt ?? 0),
    })
  },
)

/**
 * 收税：买过 Taxation 才结算；每跨过一个 12:00 按当期人口结算一天，跨过好几天就累加几天。
 * 人数不足 5 人时当天为 0，结算点照样推进。
 */
export const settleTax = System(
  'Game/SettleTax',
  {
    resources: {
      time: readResource(Time),
      villagers: readResource(Villagers),
      storage: writeResource(Storage),
      tech: writeResource(Tech),
    },
  },
  ({ resources }) => {
    const tech = resources.tech.get()
    if (tech === null || !tech.owned.includes('tax')) return
    const dueEnd = taxGateAt(resources.time.get().seconds)
    if (dueEnd <= tech.lastTaxAt) return
    const coinsPerDay = taxCoinsOf(resources.villagers.get().length)
    let lastTaxAt = tech.lastTaxAt
    let coins = 0
    for (let at = tech.lastTaxAt + DAY_GAME_SECONDS; at <= dueEnd; at += DAY_GAME_SECONDS) {
      coins += coinsPerDay
      lastTaxAt = at
    }
    resources.tech.set({ ...tech, lastTaxAt })
    if (coins <= 0) return
    const store = resources.storage.get()
    resources.storage.set({
      ...store,
      camp: { ...store.camp, coin: store.camp.coin + coins },
    })
  },
)
