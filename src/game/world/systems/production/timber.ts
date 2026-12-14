/**
 * 生产：鱼回补、种植园轮种、伐木 / 采石 / 捕鱼、锯木厂加工、熏鱼坊加工。
 */
import { System, readResource, writeResource } from '@src/ecs'
import {
  GATHER_CAPACITY,
  OMEN_AUTUMN_RAIN_GATHER,
  SAWMILL_FETCH_AMOUNT,
  SAWMILL_FETCH_AT,
} from '@src/game/core/balance'
import { isCampBuilding, stageAt } from '@src/game/core/construction'

import { efficiencyOf, machineryRateOf, moodRateOf } from '@src/game/core/efficiency'
import { homeSupplyBonusOf } from '@src/game/core/supplies'

import { sameCoord } from '@src/game/core/hex/coords'

import { pickStockSource } from '@src/game/core/hex/delivery'

import { stepTimber } from '@src/game/core/sawmill'

import {
  Grid,
  Sawmills,
  Sites,
  Storage,
  Supplies,
  Tech,
  Time,
  Villagers,
  type SawmillWork,
} from '@src/game/world/schema'

import { activeOmenOf } from './omen'
import { storesOf, takeFromStore } from './stores'

/**
 * 锯木厂加工与补料：原料够就按昼夜两档速度出木板（每块吃 2 木）；原料低于门槛就从
 * 「拿得出一车」的最近仓储搬一车进来，搬进来的木头当场从资源栏扣掉。
 * 暂停 / 没工人停产、不进料，停着的时间照常往前推，不补成产量。
 */
export const processTimber = System(
  'Game/ProcessTimber',
  {
    resources: {
      sites: readResource(Sites),
      sawmills: writeResource(Sawmills),
      storage: writeResource(Storage),
      grid: readResource(Grid),
      time: readResource(Time),
      villagers: readResource(Villagers),
      supplies: readResource(Supplies),
      tech: readResource(Tech),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const states = resources.sawmills.get()
    const supplies = resources.supplies.get()
    const machinery = machineryRateOf(resources.tech.get()?.owned)
    const timberRate =
      activeOmenOf(resources.grid.get().seed, now) === 'autumn-rain' ? OMEN_AUTUMN_RAIN_GATHER : 1
    const mills = sites.filter(
      (site) => site.building === 'sawmill' && stageAt(site, now) === 'finished',
    )
    if (mills.length === 0) {
      if (states.length > 0) resources.sawmills.set([])
      return
    }
    const campSite = sites.find((site) => isCampBuilding(site.building))
    let store = resources.storage.get()
    const next: SawmillWork[] = []
    for (const site of mills) {
      let work =
        states.find((state) => sameCoord(state.coord, site.coord)) ??
        ({ coord: site.coord, raw: 0, stored: 0, progress: 0, lastAt: now } satisfies SawmillWork)
      // 暂停 / 没工人：停产不补料，时间照常往前推
      if (site.paused || site.workers.length === 0) {
        if (work.lastAt !== now) work = { ...work, lastAt: now }
        next.push(work)
        continue
      }
      // 补料：满仓就是工作停了也不搬，只在开工时补；搬一车进原料仓，资源栏当场扣一车
      if (work.raw < SAWMILL_FETCH_AT && work.stored < GATHER_CAPACITY) {
        const source = pickStockSource(
          site.coord,
          storesOf(store, campSite),
          'wood',
          SAWMILL_FETCH_AMOUNT,
        )
        if (source !== null) {
          store = takeFromStore(store, campSite, source, 'wood', SAWMILL_FETCH_AMOUNT)
          work = { ...work, raw: work.raw + SAWMILL_FETCH_AMOUNT }
        }
      }
      const rate = efficiencyOf(
        site.building,
        site.workers,
        resources.villagers.get(),
        now,
        (villager) => moodRateOf(villager.mood),
        (villager) => homeSupplyBonusOf(supplies.homes, villager.home),
      )
      next.push(stepTimber(work, now, rate * timberRate * machinery))
    }
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (!sameStates) resources.sawmills.set(next)
    if (store !== resources.storage.get()) resources.storage.set(store)
  },
)
