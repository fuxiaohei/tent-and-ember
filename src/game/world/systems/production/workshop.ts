/**
 * 生产：鱼回补、种植园轮种、伐木 / 采石 / 捕鱼、锯木厂加工、熏鱼坊加工、砖窑烧砖、工坊打工具。
 */
import { System, readResource, writeResource } from '@src/ecs'
import {
  GATHER_CAPACITY,
  SMOKEHOUSE_FETCH_AMOUNT,
  SMOKEHOUSE_RAW_CAPACITY,
} from '@src/game/core/balance'
import { isCampBuilding, stageAt } from '@src/game/core/construction'

import { efficiencyOf, machineryRateOf, moodRateOf } from '@src/game/core/efficiency'
import { homeSupplyBonusOf } from '@src/game/core/supplies'

import { sameCoord } from '@src/game/core/hex/coords'

import { pickStockSource } from '@src/game/core/hex/delivery'

import { pickFetchKind, stepTool } from '@src/game/core/workshop'

import {
  Sites,
  Storage,
  Supplies,
  Tech,
  Time,
  Villagers,
  Workshops,
  type WorkshopWork,
} from '@src/game/world/schema'

import { storesOf, takeFromStore } from './stores'

/**
 * 工坊加工与补料：2 木头 + 2 金属出一件工具（昼夜两档速度）；两种原料各自记账，
 * 一趟只补一种——低于门槛里存量最低的先补（平手先木后金属），下一 tick 再判另一种。
 * 暂停 / 没工人停产、不进料，停着的时间照常往前推，不补成产量。
 */
export const processWorkshop = System(
  'Game/ProcessWorkshop',
  {
    resources: {
      sites: readResource(Sites),
      workshops: writeResource(Workshops),
      storage: writeResource(Storage),
      time: readResource(Time),
      villagers: readResource(Villagers),
      supplies: readResource(Supplies),
      tech: readResource(Tech),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const states = resources.workshops.get()
    const supplies = resources.supplies.get()
    const machinery = machineryRateOf(resources.tech.get()?.owned)
    const forges = sites.filter(
      (site) => site.building === 'workshop' && stageAt(site, now) === 'finished',
    )
    if (forges.length === 0) {
      if (states.length > 0) resources.workshops.set([])
      return
    }
    const campSite = sites.find((site) => isCampBuilding(site.building))
    let store = resources.storage.get()
    const next: WorkshopWork[] = []
    for (const site of forges) {
      let work =
        states.find((state) => sameCoord(state.coord, site.coord)) ??
        ({
          coord: site.coord,
          rawWood: 0,
          rawMetal: 0,
          stored: 0,
          progress: 0,
          lastAt: now,
        } satisfies WorkshopWork)
      // 暂停 / 没工人：停产不补料，时间照常往前推
      if (site.paused || site.workers.length === 0) {
        if (work.lastAt !== now) work = { ...work, lastAt: now }
        next.push(work)
        continue
      }
      // 补料：满仓就是工作停了也不搬；一趟只补一种，先补存量低的那种
      if (work.stored < GATHER_CAPACITY) {
        const stores = storesOf(store, campSite)
        const sources = {
          wood: pickStockSource(site.coord, stores, 'wood', SMOKEHOUSE_FETCH_AMOUNT),
          metal: pickStockSource(site.coord, stores, 'metal', SMOKEHOUSE_FETCH_AMOUNT),
        }
        const kind = pickFetchKind(work, {
          wood: sources.wood !== null,
          metal: sources.metal !== null,
        })
        if (kind !== null) {
          const source = sources[kind]!
          store = takeFromStore(store, campSite, source, kind, SMOKEHOUSE_FETCH_AMOUNT)
          work =
            kind === 'wood'
              ? {
                  ...work,
                  rawWood: Math.min(
                    SMOKEHOUSE_RAW_CAPACITY,
                    work.rawWood + SMOKEHOUSE_FETCH_AMOUNT,
                  ),
                }
              : {
                  ...work,
                  rawMetal: Math.min(
                    SMOKEHOUSE_RAW_CAPACITY,
                    work.rawMetal + SMOKEHOUSE_FETCH_AMOUNT,
                  ),
                }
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
      next.push(stepTool(work, now, rate * machinery))
    }
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (!sameStates) resources.workshops.set(next)
    if (store !== resources.storage.get()) resources.storage.set(store)
  },
)
