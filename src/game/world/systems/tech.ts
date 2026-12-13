/**
 * 科技与税收：买下科技扣一次费用、送经验并抬 AGE II 的上限，之后每天 12:00 把税收放进营地。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import {
  AGE3_TECH_SPECS,
  DAY_GAME_SECONDS,
  EXPERIENCE_UNLOCK_GAIN,
  TECH_SPECS,
  techCardSlots,
} from '@src/game/core/balance'
import { grantExperience } from '@src/game/core/experience'
import { spendResources } from '@src/game/core/resources'
import { taxCoinsOf, taxGateAt } from '@src/game/core/tax'
import {
  Caravan,
  Experience,
  HostInput,
  Sites,
  Storage,
  Tech,
  Time,
  Villagers,
  type TechState,
} from '@src/game/world/schema'

/**
 * 商队摆科技卡：每期行程（每年一趟）到点就从当年池子里抽 3 张（不够就全给）摆出来，
 * 买走的空着不补；换行程 / 升纪元重抽。没商队的空窗不摆也不动上一期的。
 */
export const refreshOffer = System(
  'Game/RefreshTechOffer',
  {
    resources: {
      tech: writeResource(Tech),
      caravan: readResource(Caravan),
      experience: readResource(Experience),
    },
  },
  ({ resources }) => {
    const trip = resources.caravan.get()
    if (trip === null) return
    const age = resources.experience.get().state.age
    const tech = resources.tech.get()
    const offer = tech?.offer
    if (offer !== undefined && offer.at === trip.startAt && offer.age === age) return
    const owned = tech?.owned ?? []
    resources.tech.set({
      owned,
      lastTaxAt: tech?.lastTaxAt ?? 0,
      offer: {
        at: trip.startAt,
        age,
        ids: techCardSlots(age, owned).map((card) => card.id),
      },
    })
  },
)

/**
 * 买科技：AGE II 三张与 AGE III 的 `land1`（拓土）能真买，其余 AGE III 卡只展示；
 * 已经买过 / 付不起都当没点。买 Taxation 时把结算起点设成最近的 12:00 ——
 * 当天正午前买，当天就能收到第一笔。
 */
export const buyTech = System(
  'Game/BuyTech',
  {
    resources: {
      time: readResource(Time),
      sites: readResource(Sites),
      storage: writeResource(Storage),
      tech: writeResource(Tech),
      experience: writeResource(Experience),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const id = services.input.buyTech
    services.input.buyTech = undefined
    if (id === undefined) return
    const spec =
      TECH_SPECS.find((entry) => entry.id === id) ??
      (id === 'land1' ? AGE3_TECH_SPECS.find((entry) => entry.id === id) : undefined)
    if (spec === undefined) return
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
    const next: TechState = {
      owned: [...owned, id],
      lastTaxAt: id === 'tax' ? taxGateAt(resources.time.get().seconds) : (tech?.lastTaxAt ?? 0),
      // 本期摆的卡不跟着重摆：买走的那张就空着，下一期商队来了再抽
      offer: tech?.offer,
    }
    resources.tech.set(next)
    // 买下送经验，变动排进队列给 toast 报；科技同时是 AGE II 的解锁项，先记进 owned 再算上限
    resources.experience.set(
      grantExperience(resources.experience.get(), resources.sites.get(), next, {
        reason: 'tech',
        amount: EXPERIENCE_UNLOCK_GAIN,
      }),
    )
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
