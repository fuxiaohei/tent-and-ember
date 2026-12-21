/**
 * 羊毛链：牧场被动产毛、织坊 4 羊毛 → 1 布。简单版直接读写全局仓储，
 * 不接补料车 / 原料仓 / 产品缓冲；产出按营地仓容夹取，羊毛从营地 + 各仓库贪心扣。
 * 暂停 / 没工人停产，停着的时间照常往前推，不补成产量。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { isCampBuilding, stageAt, storageCapacityOf } from '@src/game/core/construction'
import { efficiencyOf, machineryRateOf, moodRateOf } from '@src/game/core/efficiency'
import { homeSupplyBonusOf } from '@src/game/core/supplies'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { RESOURCE_KINDS, type ResourceKind } from '@src/game/core/resources'
import { stepLoom, stepRanch } from '@src/game/core/woolChain'
import {
  Looms,
  Ranches,
  Sites,
  Storage,
  Supplies,
  Tech,
  Time,
  Villagers,
  type LoomWork,
  type RanchWork,
  type StoreState,
} from '@src/game/world/schema'
import { storesOf, takeFromStore } from './stores'

/** 营地仓还能收多少：全资源合计 against 营地上限 */
function headroomOf(store: StoreState): number {
  const cap = storageCapacityOf('base-camp') ?? 0
  const used = RESOURCE_KINDS.reduce((sum, kind) => sum + store.camp[kind], 0)
  return Math.max(0, cap - used)
}

function addToCamp(store: StoreState, kind: ResourceKind, amount: number): StoreState {
  return { ...store, camp: { ...store.camp, [kind]: store.camp[kind] + amount } }
}

/** 从营地 + 各仓库贪心扣一种资源；返回扣完的仓储 */
function takeKind(
  store: StoreState,
  campSite: { readonly coord: TileCoord } | undefined,
  kind: ResourceKind,
  amount: number,
): StoreState {
  let left = amount
  let next = store
  for (const source of storesOf(store, campSite)) {
    if (left <= 0) break
    const have = source.stock[kind]
    const take = Math.min(left, have)
    if (take <= 0) continue
    next = takeFromStore(next, campSite, source.coord, kind, take)
    left -= take
  }
  return next
}

function woolIn(store: StoreState): number {
  return store.camp.wool + store.warehouses.reduce((sum, w) => sum + w.stock.wool, 0)
}

/** 牧场：建成分配了工人就按节奏产毛进营地仓；仓满停等 */
export const processRanch = System(
  'Game/ProcessRanch',
  {
    resources: {
      sites: readResource(Sites),
      ranches: writeResource(Ranches),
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
    const states = resources.ranches.get()
    const machinery = machineryRateOf(resources.tech.get()?.owned)
    const ranches = sites.filter(
      (site) => site.building === 'ranch' && stageAt(site, now) === 'finished',
    )
    if (ranches.length === 0) {
      if (states.length > 0) resources.ranches.set([])
      return
    }
    let store = resources.storage.get()
    const next: RanchWork[] = []
    for (const site of ranches) {
      let work =
        states.find((state) => sameCoord(state.coord, site.coord)) ??
        ({ coord: site.coord, progress: 0, lastAt: now } satisfies RanchWork)
      if (site.paused || site.workers.length === 0) {
        if (work.lastAt !== now) work = { ...work, lastAt: now }
        next.push(work)
        continue
      }
      const rate = efficiencyOf(
        site.building,
        site.workers,
        resources.villagers.get(),
        now,
        (villager) => moodRateOf(villager.mood),
        (villager) => homeSupplyBonusOf(resources.supplies.get().homes, villager.home),
      )
      const stepped = stepRanch(work, now, rate * machinery, headroomOf(store))
      work = stepped.work
      if (stepped.wool > 0) store = addToCamp(store, 'wool', stepped.wool)
      next.push(work)
    }
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (!sameStates) resources.ranches.set(next)
    if (store !== resources.storage.get()) resources.storage.set(store)
  },
)

/** 织坊：建成分配了工人就按节奏把羊毛换成布；羊毛不足 / 仓满停等不丢料 */
export const processLoom = System(
  'Game/ProcessLoom',
  {
    resources: {
      sites: readResource(Sites),
      looms: writeResource(Looms),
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
    const states = resources.looms.get()
    const machinery = machineryRateOf(resources.tech.get()?.owned)
    const looms = sites.filter(
      (site) => site.building === 'loom' && stageAt(site, now) === 'finished',
    )
    if (looms.length === 0) {
      if (states.length > 0) resources.looms.set([])
      return
    }
    const campSite = sites.find((site) => isCampBuilding(site.building))
    let store = resources.storage.get()
    const next: LoomWork[] = []
    for (const site of looms) {
      let work =
        states.find((state) => sameCoord(state.coord, site.coord)) ??
        ({ coord: site.coord, progress: 0, lastAt: now } satisfies LoomWork)
      if (site.paused || site.workers.length === 0) {
        if (work.lastAt !== now) work = { ...work, lastAt: now }
        next.push(work)
        continue
      }
      const rate = efficiencyOf(
        site.building,
        site.workers,
        resources.villagers.get(),
        now,
        (villager) => moodRateOf(villager.mood),
        (villager) => homeSupplyBonusOf(resources.supplies.get().homes, villager.home),
      )
      const stepped = stepLoom(work, now, rate * machinery, woolIn(store), headroomOf(store))
      work = stepped.work
      if (stepped.woolUsed > 0) store = takeKind(store, campSite, 'wool', stepped.woolUsed)
      if (stepped.cloth > 0) store = addToCamp(store, 'cloth', stepped.cloth)
      next.push(work)
    }
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (!sameStates) resources.looms.set(next)
    if (store !== resources.storage.get()) resources.storage.set(store)
  },
)