/**
 * 生产：鱼回补、种植园轮种、伐木 / 采石 / 捕鱼、锯木厂加工、熏鱼坊加工。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import {
  GATHER_CAPACITY,
  OMEN_AUTUMN_RAIN_GATHER,
  OMEN_COLD_SPRING_GROW,
  OMEN_FISH_BOOM,
  OMEN_FISH_FAMINE,
  SAWMILL_FETCH_AMOUNT,
  SAWMILL_FETCH_AT,
  SMOKEHOUSE_FETCH_AMOUNT,
  SMOKEHOUSE_RAW_CAPACITY,
} from '@src/game/core/balance'
import {
  coverageRadiusOf,
  isCampBuilding,
  stageAt,
  totalGameSecondsOf,
} from '@src/game/core/construction'
import { advanceFarm, createFarm, cropChoicesOf, farmSlots } from '@src/game/core/farm'
import { efficiencyOf, moodRateOf } from '@src/game/core/efficiency'
import { calendarAt } from '@src/game/core/gameTime'
import { sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { recoverFish } from '@src/game/core/hex/fish'
import {
  GATHER_SPECS,
  gatherResource,
  type GatherWorld,
  type SiteHarvest,
} from '@src/game/core/hex/harvest'
import { pickStockSource, type StockStore } from '@src/game/core/hex/delivery'
import { omenOf, omenSeasonOf, type Omen } from '@src/game/core/omen'
import { stepTimber } from '@src/game/core/sawmill'
import { pickFetchKind, stepSmoke } from '@src/game/core/smokehouse'
import { isFrozenSeason } from '@src/game/core/season'
import {
  Caravan,
  CaravanPost,
  Fish,
  Grid,
  Harvests,
  HostInput,
  Plantations,
  Props,
  Sawmills,
  Sites,
  Smokehouses,
  Storage,
  Tech,
  Tiles,
  Time,
  Villagers,
  type SawmillWork,
  type SmokehouseWork,
  type StoreState,
} from '@src/game/world/schema'


/** 当前季生效的年景：不属当季是 `null` */
function activeOmenOf(seed: number, seconds: number): Omen | null {
  const cal = calendarAt(seconds)
  const omen = omenOf(seed, cal.year)
  return omenSeasonOf(omen) === cal.season ? omen : null
}

/**
 * 鱼回补：每 2 游戏小时 +1 到 cap。数学在 `core/hex/fish.ts` 的 `recoverFish`，
 * 一轮没变化就原样交回、不写资源。鱼汛 / 鱼荒那季换回补步长。
 */
export const fishRecovery = System(
  'Game/FishRecovery',
  {
    resources: { fish: writeResource(Fish), grid: readResource(Grid), time: readResource(Time) },
  },
  ({ resources }) => {
    const stocks = resources.fish.get()
    const now = resources.time.get().seconds
    const omen = activeOmenOf(resources.grid.get().seed, now)
    const rate = omen === 'fish-boom' ? OMEN_FISH_BOOM : omen === 'fish-famine' ? OMEN_FISH_FAMINE : 1
    const next = recoverFish(stocks, now, rate)
    if (next !== stocks) resources.fish.set(next)
  },
)

/**
 * 种植园：建成后把六邻里的空地变成田，轮种、生长、采摘，食物进场地库存。
 * 冬天由 `advanceFarm` 把成熟 / 在采的田冻成收获完，未熟的停止生长。
 */
export const growPlantations = System(
  'Game/GrowPlantations',
  {
    resources: {
      sites: readResource(Sites),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      time: readResource(Time),
      caravan: readResource(Caravan),
      caravanPost: readResource(CaravanPost),
      villagers: readResource(Villagers),
      plantations: writeResource(Plantations),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const farms = resources.plantations.get()
    const tiles = resources.tiles.get()
    const seed = resources.grid.get().seed
    const frozen = isFrozenSeason(calendarAt(now).season)
    const growTime = activeOmenOf(seed, now) === 'cold-spring' ? OMEN_COLD_SPRING_GROW : 1
    let next = farms
    let changed = false
    const claimed = new Set<string>()
    for (const farm of farms) {
      for (const coord of farm.order) claimed.add(tileKey(coord))
    }
    // 商队正在用的落脚格不再给新建的种植园占
    const caravan = resources.caravan.get()
    if (caravan !== null) claimed.add(tileKey(caravan.target))
    for (const site of sites) {
      if (site.building !== 'plantation' || stageAt(site, now) !== 'finished') continue
      const index = next.findIndex((farm) => sameCoord(farm.coord, site.coord))
      if (index >= 0) {
        const advanced = advanceFarm(
          next[index]!,
          now,
          seed,
          frozen,
          site.paused,
          site.workers.length > 0,
          efficiencyOf(site.building, site.workers, resources.villagers.get(), now, (villager) =>
            moodRateOf(villager.mood),
          ),
          growTime,
        )
        if (advanced !== next[index]) {
          next = next.map((farm, at) => (at === index ? advanced : farm))
          changed = true
        }
        continue
      }
      const slots = farmSlots(
        site.coord,
        tiles,
        sites,
        claimed,
        resources.caravanPost.get()?.coord ?? null,
      )
      for (const coord of slots) claimed.add(tileKey(coord))
      const farm = createFarm(site.coord, slots, now, seed, frozen)
      next = [...next, farm]
      changed = true
    }
    if (changed) resources.plantations.set(next)
  },
)

/**
 * 换种植园的作物：玉米要买下 Corn 科技才能选。
 *
 * 只改这座园以后新种的田 —— 已经种下的田连作物带产量带采摘速度都不动。
 */
export const setPlantationCrop = System(
  'Game/SetPlantationCrop',
  {
    resources: {
      plantations: writeResource(Plantations),
      tech: readResource(Tech),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.plantationCrop
    services.input.plantationCrop = undefined
    if (request === undefined) return
    const owned = resources.tech.get()?.owned ?? []
    if (!cropChoicesOf(owned).includes(request.crop)) return
    const farms = resources.plantations.get()
    const index = farms.findIndex((farm) => sameCoord(farm.coord, request.coord))
    if (index < 0) return
    const farm = farms[index]!
    if (farm.crop === request.crop) return
    resources.plantations.set(
      farms.map((entry, at) => (at === index ? { ...entry, crop: request.crop } : entry)),
    )
  },
)

/**
 * 采集：建成的伐木场采林地、采石场采石头、渔场捞湖里的鱼，一格只归一座场子。
 * 木石从最近的一格开始，渔场从鱼最多的水格开始（含自己那一格）。
 *
 * 速率、选格与采完换格都在 `core/hex/harvest.ts`（按建筑查 `GATHER_SPECS`）；
 * 这里只负责把每座场子的状态接上，变了才写格子表、树石、鱼与采集状态。
 */
export const gatherResources = System(
  'Game/GatherResources',
  {
    resources: {
      sites: readResource(Sites),
      harvests: writeResource(Harvests),
      tiles: writeResource(Tiles),
      props: writeResource(Props),
      fish: writeResource(Fish),
      grid: readResource(Grid),
      time: readResource(Time),
      villagers: readResource(Villagers),
    },
  },
  ({ resources }) => {
    const sites = resources.sites.get()
    const states = resources.harvests.get()
    const now = resources.time.get().seconds
    const omen = activeOmenOf(resources.grid.get().seed, now)
    const finished = sites.filter(
      (site) => GATHER_SPECS[site.building] !== undefined && stageAt(site, now) === 'finished',
    )
    /** 还在场上、这一帧不采的状态（升级 / 施工中）：原样留着，场里的存货与进度都不丢 */
    const idle = states.filter(
      (state) =>
        !finished.some((site) => sameCoord(site.coord, state.camp)) &&
        sites.some((site) => sameCoord(site.coord, state.camp)),
    )
    if (finished.length === 0) {
      const idleSame =
        idle.length === states.length && idle.every((state, index) => state === states[index])
      if (!idleSame) resources.harvests.set(idle)
      return
    }
    const originalTiles = resources.tiles.get()
    const originalProps = resources.props.get()
    const originalFish = resources.fish.get()
    const originalWorld: GatherWorld = {
      tiles: originalTiles,
      props: originalProps,
      fish: originalFish,
      frozen: isFrozenSeason(calendarAt(now).season),
    }
    let world = originalWorld
    const next: SiteHarvest[] = [...idle]
    /** 这一帧已经归前面几座场子的目标格：一格只归一座场子采 */
    const claimed = new Set<string>()
    for (const site of finished) {
      const spec = GATHER_SPECS[site.building]
      if (spec === undefined) continue
      // 暂停 / 没工人：保留采集状态不推进，lastAt 由补人时对齐
      if (site.paused || site.workers.length === 0) {
        const state = states.find((entry) => sameCoord(entry.camp, site.coord))
        if (state !== undefined) next.push(state)
        continue
      }
      const prev = states.find((state) => sameCoord(state.camp, site.coord)) ?? {
        camp: site.coord,
        target: null,
        targetAmount: 0,
        taken: 0,
        stored: 0,
        lastAt: now,
      }
      // 施工期间不采：采样起点至少从建成那一刻算，别把工期（如伐木场升级）补成产值
      const finishedAt =
        site.startedAt === null ? 0 : site.startedAt + totalGameSecondsOf(site.building)
      // 秋雨连绵只压木石，渔场照常
      const gatherRate =
        omen === 'autumn-rain' && spec.resource !== 'fish' ? OMEN_AUTUMN_RAIN_GATHER : 1
      const step = gatherResource(
        finishedAt > prev.lastAt ? { ...prev, lastAt: finishedAt } : prev,
        spec,
        world,
        now,
        coverageRadiusOf(site.building) ?? 0,
        claimed,
        efficiencyOf(site.building, site.workers, resources.villagers.get(), now, (villager) =>
          moodRateOf(villager.mood),
        ) * gatherRate,
      )
      next.push(step.harvest)
      if (step.harvest.target !== null) claimed.add(tileKey(step.harvest.target))
      world = step.world
    }
    // 一份都没变就什么都不写：暂停时快照照旧交回同一个对象
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (sameStates && world === originalWorld) return
    resources.harvests.set(next)
    if (world.tiles !== originalTiles) resources.tiles.set(world.tiles)
    if (world.props !== originalProps) resources.props.set(world.props)
    if (world.fish !== originalFish) resources.fish.set(world.fish)
  },
)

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
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const states = resources.sawmills.get()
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
        const source = pickStockSource(site.coord, storesOf(store, campSite), 'wood', SAWMILL_FETCH_AMOUNT)
        if (source !== null) {
          store = takeFromStore(store, campSite, source, 'wood', SAWMILL_FETCH_AMOUNT)
          work = { ...work, raw: work.raw + SAWMILL_FETCH_AMOUNT }
        }
      }
      const rate = efficiencyOf(site.building, site.workers, resources.villagers.get(), now, (
        villager,
      ) => moodRateOf(villager.mood))
      next.push(stepTimber(work, now, rate * timberRate))
    }
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (!sameStates) resources.sawmills.set(next)
    if (store !== resources.storage.get()) resources.storage.set(store)
  },
)

/** 营地 + 各仓库的库存清单，补料来源从这里挑 */
function storesOf(
  store: StoreState,
  campSite: { readonly coord: TileCoord } | undefined,
): readonly StockStore[] {
  return [
    ...(campSite === undefined ? [] : [{ coord: campSite.coord, stock: store.camp }]),
    ...store.warehouses.map((warehouse) => ({ coord: warehouse.coord, stock: warehouse.stock })),
  ]
}

/** 从命中的仓储里扣一种资源一车；营地排在仓库前扣 */
function takeFromStore(
  store: StoreState,
  campSite: { readonly coord: TileCoord } | undefined,
  source: TileCoord,
  kind: 'wood' | 'fish',
  amount: number,
): StoreState {
  const fromCamp = campSite !== undefined && sameCoord(source, campSite.coord)
  return {
    ...store,
    camp: fromCamp ? { ...store.camp, [kind]: store.camp[kind] - amount } : store.camp,
    warehouses: fromCamp
      ? store.warehouses
      : store.warehouses.map((warehouse) =>
          sameCoord(warehouse.coord, source)
            ? {
                ...warehouse,
                stock: { ...warehouse.stock, [kind]: warehouse.stock[kind] - amount },
              }
            : warehouse,
        ),
  }
}

/**
 * 熏鱼坊加工与补料：鱼 + 木头各 1 出一条熏鱼（昼夜两档速度）；两种原料各自记账，
 * 一趟只补一种——低于门槛里存量最低的先补（平手先木后鱼），下一 tick 再判另一种。
 * 暂停 / 没工人停产、不进料，停着的时间照常往前推，不补成产量。
 */
export const processSmokehouse = System(
  'Game/ProcessSmokehouse',
  {
    resources: {
      sites: readResource(Sites),
      smokehouses: writeResource(Smokehouses),
      storage: writeResource(Storage),
      time: readResource(Time),
      villagers: readResource(Villagers),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const states = resources.smokehouses.get()
    const shops = sites.filter(
      (site) => site.building === 'smokehouse' && stageAt(site, now) === 'finished',
    )
    if (shops.length === 0) {
      if (states.length > 0) resources.smokehouses.set([])
      return
    }
    const campSite = sites.find((site) => isCampBuilding(site.building))
    let store = resources.storage.get()
    const next: SmokehouseWork[] = []
    for (const site of shops) {
      let work =
        states.find((state) => sameCoord(state.coord, site.coord)) ??
        ({
          coord: site.coord,
          rawWood: 0,
          rawFish: 0,
          stored: 0,
          progress: 0,
          lastAt: now,
        } satisfies SmokehouseWork)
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
          fish: pickStockSource(site.coord, stores, 'fish', SMOKEHOUSE_FETCH_AMOUNT),
        }
        const kind = pickFetchKind(work, {
          wood: sources.wood !== null,
          fish: sources.fish !== null,
        })
        if (kind !== null) {
          const source = sources[kind]!
          store = takeFromStore(store, campSite, source, kind, SMOKEHOUSE_FETCH_AMOUNT)
          work =
            kind === 'wood'
              ? {
                  ...work,
                  rawWood: Math.min(SMOKEHOUSE_RAW_CAPACITY, work.rawWood + SMOKEHOUSE_FETCH_AMOUNT),
                }
              : {
                  ...work,
                  rawFish: Math.min(SMOKEHOUSE_RAW_CAPACITY, work.rawFish + SMOKEHOUSE_FETCH_AMOUNT),
                }
        }
      }
      const rate = efficiencyOf(site.building, site.workers, resources.villagers.get(), now, (
        villager,
      ) => moodRateOf(villager.mood))
      next.push(stepSmoke(work, now, rate))
    }
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (!sameStates) resources.smokehouses.set(next)
    if (store !== resources.storage.get()) resources.storage.set(store)
  },
)
