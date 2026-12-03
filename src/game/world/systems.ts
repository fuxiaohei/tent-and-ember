/**
 * 世界的系统与顺序。
 */
import { System, readResource, schedule, service, writeResource } from '@src/ecs'
import {
  CART_LOAD,
  CAMP_UPGRADE_POP,
  DAY_GAME_SECONDS,
  EXPERIENCE_CAMP_GAIN,
  GATHER_CAPACITY,
  SAWMILL_FETCH_AMOUNT,
  SAWMILL_FETCH_AT,
  VILLAGER_FUEL_GAME_SECONDS,
  VILLAGER_MEAL_GAME_SECONDS,
  VILLAGER_MEAL_SETTLE_GAME_SECONDS,
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WINTER_MEAL_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
  workHoursOf,
} from '@src/game/core/balance'
import { consumeCycle, mealRng, upkeepCostOf } from '@src/game/core/consumption'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import {
  addExperience,
  noticeExperience,
  settleExperienceHour,
  upgradeExperience,
} from '@src/game/core/experience'
import {
  campAnnexCandidates,
  campUpgradeBlock,
  campUpgradeCost,
  isCampBuilding,
} from '@src/game/core/construction'
import { advanceFarm, createFarm, farmSlots } from '@src/game/core/farm'
import {
  buildCostOf,
  coverageRadiusOf,
  housingOf,
  isPausable,
  jobSlotsOf,
  placeBlock,
  stageAt,
  storageCapacityOf,
} from '@src/game/core/construction'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { caravanPostOf } from '@src/game/core/hex/caravanPost'
import { advanceGameSeconds, calendarAt, clockAt, isWorkHour } from '@src/game/core/gameTime'
import {
  pickStoreForCart,
  RESOURCE_TREND_GAME_SECONDS,
  startCartTrip,
  cartDepartThreshold,
  cartQueueOrder,
  storeOptionsWithInFlight,
  type CartTrip,
  type StoreOption,
} from '@src/game/core/hex/delivery'
import { recoverFish } from '@src/game/core/hex/fish'
import { sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import {
  GATHER_SPECS,
  gatherResource,
  type GatherWorld,
  type SiteHarvest,
} from '@src/game/core/hex/harvest'
import { pickWoodSource, stepTimber } from '@src/game/core/sawmill'
import { roadTo, routeBetween, routeEdges, withLinks } from '@src/game/core/hex/roads'
import { isFrozenSeason } from '@src/game/core/season'
import { totalHeldResources } from '@src/game/core/trend'
import {
  addStock,
  EMPTY_RESOURCES,
  RESOURCE_KINDS,
  spendResources,
  storageTotal,
  storeResource,
  trendStep,
  type ResourceCost,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import { idleVillagers, villagersAt, type Villager } from '@src/game/core/villagers'
import {
  Carts,
  CaravanPost,
  Consumption,
  Experience,
  Fish,
  Grid,
  Plantations,
  Harvests,
  HostInput,
  Props,
  Roads,
  Sawmills,
  Sites,
  Storage,
  Tiles,
  Time,
  Villagers,
  type SawmillWork,
} from '@src/game/world/schema'

/**
 * 时间往前推一帧：现实 1 秒 = 游戏 10 分钟 × 倍率。
 * `realSeconds` / `speed` 读完清零 —— 漏清会让同一段现实时间或同一次换档重复生效。
 */
export const advanceTime = System(
  'Game/AdvanceTime',
  {
    resources: { time: writeResource(Time) },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const requestedSpeed = services.input.speed
    services.input.speed = undefined
    const realSeconds = services.input.realSeconds
    services.input.realSeconds = 0

    const time = resources.time.get()
    const speed = requestedSpeed ?? time.speed
    const seconds = advanceGameSeconds(time.seconds, realSeconds, speed)
    if (seconds !== time.seconds || speed !== time.speed) {
      resources.time.set({ seconds, speed })
    }
  },
)

/**
 * 落一座建筑：读完 `place` 就地清空；不能造就当没点。
 *
 * 规则在 `core/construction.ts`（`placeBlock`）：地、树石、占地、可达，最后看仓储够不够费用。
 * 阶段与进度不存，读模型按动工时刻现算。落地时从仓储扣掉这一座的费用。
 *
 * 顺带铺路：从这一格往外接到最近的一格路或建筑上（第一座建筑没得接，不铺）。
 */
export const placeBuilding = System(
  'Game/PlaceBuilding',
  {
    resources: {
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      sites: writeResource(Sites),
      caravanPost: writeResource(CaravanPost),
      roads: writeResource(Roads),
      storage: writeResource(Storage),
      plantations: readResource(Plantations),
      experience: writeResource(Experience),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.place
    if (request === undefined) return
    services.input.place = undefined
    const sites = resources.sites.get()
    const store = resources.storage.get()
    const fields = resources.plantations.get().flatMap((farm) => farm.order)
    const stock = store.warehouses.reduce(
      (total, warehouse) => addStock(total, warehouse.stock),
      store.camp,
    )
    if (
      placeBlock(
        request.building,
        request.coord,
        resources.tiles.get(),
        sites,
        stock,
        fields,
        resources.caravanPost.get(),
      ) !== null
    ) {
      return
    }
    const cost = buildCostOf(request.building)
    if (cost.length > 0) {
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
    }
    resources.sites.set([
      ...sites,
      {
        building: request.building,
        coord: request.coord,
        // 有岗位的建筑等人到齐才动工，其它建筑落位即开工
        startedAt: jobSlotsOf(request.building) > 0 ? null : resources.time.get().seconds,
        workers: [],
        paused: false,
      },
    ])
    // 市场落下的同趟定商队出现点：地图边缘离市场最近的格，挑定写档不再挪
    if (request.building === 'market') {
      const placed = resources.sites.get()
      resources.caravanPost.set(
        caravanPostOf(
          resources.grid.get().cells,
          resources.tiles.get(),
          placed,
          request.coord,
          fields,
        ),
      )
    }
    // 放下营地送经验：变动排进队列，toast 按它报消息
    if (request.building === 'base-camp') {
      const experience = resources.experience.get()
      const state = addExperience(experience.state, EXPERIENCE_CAMP_GAIN)
      resources.experience.set(
        noticeExperience(experience, state, [
          { reason: 'camp', delta: state.value - experience.state.value },
        ]),
      )
    }
    // 新建筑自己还没记账：先按已有的路网找最近的一格接上（渔场铺到岸边）
    const roads = resources.roads.get()
    const tiles = resources.tiles.get()
    const access = accessTileOf(request.coord, request.building, tiles)
    const network = { roads, sites: sites.map((site) => site.coord) }
    resources.roads.set(withLinks(roads, roadTo(access, network, tiles)))
  },
)

/**
 * 暂停 / 恢复一座建成的生产建筑：只翻开关，工人由 `assignJobs` 统一清 / 补。
 * 在途车没回来之前 `assignJobs` 先不动人。
 */
export const setSitePause = System(
  'Game/SetSitePause',
  {
    resources: { sites: writeResource(Sites), time: readResource(Time) },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.sitePause
    services.input.sitePause = undefined
    if (request === undefined) return
    const sites = resources.sites.get()
    const index = sites.findIndex((site) => sameCoord(site.coord, request.coord))
    if (index < 0) return
    const site = sites[index]!
    if (!isPausable(site.building) || stageAt(site, resources.time.get().seconds) !== 'finished') {
      return
    }
    if (site.paused === request.paused) return
    resources.sites.set(
      sites.map((current, at) =>
        at === index ? { ...current, paused: request.paused } : current,
      ),
    )
  },
)

/** 选附属格的随机盐：和吃饭 / 发车分开，换一档不会撞域 */
const CAMP_UPGRADE_SEED_SALT = 6199

/**
 * 营地升级成 grand camp：条件齐了才动 —— 随机挑一个附属格、扣费用、
 * 经验清零进 AGE II、+4 闲人；主格工地换 grand camp、记下附属格、立即动工。
 * 建造期间数值照旧（grand camp 与 basecamp 同一份规格）。
 */
export const upgradeCamp = System(
  'Game/UpgradeCamp',
  {
    resources: {
      sites: writeResource(Sites),
      storage: writeResource(Storage),
      experience: writeResource(Experience),
      villagers: writeResource(Villagers),
      plantations: readResource(Plantations),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    if (services.input.upgradeCamp !== true) return
    services.input.upgradeCamp = undefined
    const sites = resources.sites.get()
    const campIndex = sites.findIndex((site) => site.building === 'base-camp')
    if (campIndex < 0) return
    const camp = sites[campIndex]!
    const tiles = resources.tiles.get()
    const fields = resources.plantations.get().flatMap((farm) => farm.order)
    const store = resources.storage.get()
    const stock = store.warehouses.reduce(
      (total, warehouse) => addStock(total, warehouse.stock),
      store.camp,
    )
    const experience = resources.experience.get()
    const now = resources.time.get().seconds
    if (campUpgradeBlock(tiles, sites, fields, stock, experience.state.value, now) !== null) return
    const candidates = campAnnexCandidates(camp.coord, tiles, sites, fields)
    const roll = mulberry32(
      mixSeed(resources.grid.get().seed, Math.floor(now), CAMP_UPGRADE_SEED_SALT),
    )()
    const pick = candidates[Math.floor(roll * candidates.length)]!
    const paid = spendResources(
      [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)],
      campUpgradeCost(),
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
    resources.experience.set({ ...experience, state: upgradeExperience(experience.state) })
    resources.sites.set(
      sites.map((site, at) =>
        at === campIndex ? { ...site, building: 'grand-camp', annex: pick, startedAt: now } : site,
      ),
    )
    const villagers = resources.villagers.get()
    resources.villagers.set([
      ...villagers,
      ...villagersAt(camp.coord, resources.grid.get().seed, villagers.length, CAMP_UPGRADE_POP),
    ])
  },
)

/**
 * 鱼回补：每 2 游戏小时 +1 到 cap。数学在 `core/hex/fish.ts` 的 `recoverFish`，
 * 一轮没变化就原样交回、不写资源。
 */
export const fishRecovery = System(
  'Game/FishRecovery',
  {
    resources: { fish: writeResource(Fish), time: readResource(Time) },
  },
  ({ resources }) => {
    const stocks = resources.fish.get()
    const next = recoverFish(stocks, resources.time.get().seconds)
    if (next !== stocks) resources.fish.set(next)
  },
)

/**
 * 人口：营地 / 居住营地一建成，就按「地图种子 + 住址格」长出这一批人。
 * 判重看住址格，所以同一座住址只长一次；工作地以后由岗位系统改。
 */
export const growPopulation = System(
  'Game/GrowPopulation',
  {
    resources: {
      sites: readResource(Sites),
      time: readResource(Time),
      grid: readResource(Grid),
      villagers: writeResource(Villagers),
    },
  },
  ({ resources }) => {
    const villagers = resources.villagers.get()
    const now = resources.time.get().seconds
    const grown: Villager[] = []
    let nextId = villagers.length
    for (const site of resources.sites.get()) {
      const housing = housingOf(site.building)
      if (housing === 0 || stageAt(site, now) !== 'finished') continue
      if (villagers.some((villager) => sameCoord(villager.home, site.coord))) continue
      grown.push(...villagersAt(site.coord, resources.grid.get().seed, nextId, housing))
      nextId += housing
    }
    if (grown.length > 0) resources.villagers.set([...villagers, ...grown])
  },
)

/**
 * 派工：先让暂停的场放人，再给有岗位的工地按空缺补人。
 *
 * 暂停的场在在途车回来之前先留着工人；车一没就清空 `workers`，村民回到闲人。
 * 到岗时间按路网算：营地 → 沿路 → 工地，每格 `VILLAGER_TILE_GAME_SECONDS`，
 * 上班赶路按 `VILLAGER_WORK_WALK_MULTIPLIER` 加速。
 * `startedAt` 只在还没有时写，已建成的场补人不回退阶段。
 */
export const assignJobs = System(
  'Game/AssignJobs',
  {
    resources: {
      sites: writeResource(Sites),
      villagers: writeResource(Villagers),
      harvests: writeResource(Harvests),
      carts: readResource(Carts),
      roads: readResource(Roads),
      tiles: readResource(Tiles),
      time: readResource(Time),
    },
  },
  ({ resources }) => {
    const villagers = resources.villagers.get()
    const sites = resources.sites.get()
    if (villagers.length === 0 || sites.length === 0) return
    const roads = resources.roads.get()
    const tiles = resources.tiles.get()
    const carts = resources.carts.get()
    const now = resources.time.get().seconds

    // 暂停的场：在途车都回来了就把工人退回闲人
    const released = new Set<number>()
    let nextSites = sites.map((site) => {
      if (!site.paused || site.workers.length === 0) return site
      if (carts.some((trip) => sameCoord(trip.camp, site.coord))) return site
      for (const worker of site.workers) released.add(worker.id)
      return { ...site, workers: [] }
    })
    let nextVillagers = villagers
    if (released.size > 0) {
      nextVillagers = villagers.map((villager) =>
        released.has(villager.id) ? { ...villager, workplace: null } : villager,
      )
    }

    const taken = new Set<number>()
    const assigned: { readonly id: number; readonly site: number; readonly arriveAt: number }[] = []
    for (let index = 0; index < nextSites.length; index++) {
      const site = nextSites[index]!
      if (site.paused) continue
      const slots = jobSlotsOf(site.building)
      if (slots === 0 || site.workers.length >= slots) continue
      const picked = idleVillagers(
        nextVillagers.filter((villager) => !taken.has(villager.id)),
        slots - site.workers.length,
      )
      if (picked.length === 0) continue
      for (const villager of picked) {
        // 每个工人从自己的住址出发；再给「空位 → 住址」那一段算一格
        const route = routeBetween(villager.home, site.coord, roads, tiles, false)
        const edges = routeEdges(route, villager.home, site.coord)
        const arriveAt =
          now + ((edges + 1) * VILLAGER_TILE_GAME_SECONDS) / VILLAGER_WORK_WALK_MULTIPLIER
        taken.add(villager.id)
        assigned.push({ id: villager.id, site: index, arriveAt })
      }
    }
    if (assigned.length === 0) {
      if (released.size > 0) {
        resources.villagers.set(nextVillagers)
        resources.sites.set(nextSites)
      }
      return
    }

    const workplace = new Map(assigned.map((entry) => [entry.id, nextSites[entry.site]!.coord]))
    nextVillagers = nextVillagers.map((villager) => {
      const coord = workplace.get(villager.id)
      return coord === undefined ? villager : { ...villager, workplace: coord }
    })
    /** 这一帧补到人的场：采集状态从这一刻重新算，没人的那段时间不算产量 */
    const staffed = new Set(assigned.map((entry) => entry.site))
    nextSites = nextSites.map((site, index) => {
      const crew = assigned.filter((entry) => entry.site === index)
      if (crew.length === 0) return site
      const workers = [...site.workers, ...crew.map(({ id, arriveAt }) => ({ id, arriveAt }))]
      const full = workers.length >= jobSlotsOf(site.building)
      return {
        ...site,
        workers,
        startedAt: site.startedAt ?? (full ? Math.max(...workers.map((worker) => worker.arriveAt)) : null),
      }
    })

    const harvests = resources.harvests.get()
    let nextHarvests = harvests
    if (staffed.size > 0) {
      let changed = false
      const bumped = harvests.map((state) => {
        const index = nextSites.findIndex((site) => sameCoord(site.coord, state.camp))
        if (index < 0 || !staffed.has(index)) return state
        changed = true
        return { ...state, lastAt: now }
      })
      if (changed) nextHarvests = bumped
    }

    resources.villagers.set(nextVillagers)
    resources.sites.set(nextSites)
    if (nextHarvests !== harvests) resources.harvests.set(nextHarvests)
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
      caravanPost: readResource(CaravanPost),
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
    let next = farms
    let changed = false
    const claimed = new Set<string>()
    for (const farm of farms) {
      for (const coord of farm.order) claimed.add(tileKey(coord))
    }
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
        )
        if (advanced !== next[index]) {
          next = next.map((farm, at) => (at === index ? advanced : farm))
          changed = true
        }
        continue
      }
      const slots = farmSlots(site.coord, tiles, sites, claimed, resources.caravanPost.get())
      for (const coord of slots) claimed.add(tileKey(coord))
      const farm = createFarm(site.coord, slots, now, seed, frozen)
      next = [...next, farm]
      changed = true
    }
    if (changed) resources.plantations.set(next)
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
      time: readResource(Time),
    },
  },
  ({ resources }) => {
    const sites = resources.sites.get()
    const states = resources.harvests.get()
    const now = resources.time.get().seconds
    const finished = sites.filter(
      (site) => GATHER_SPECS[site.building] !== undefined && stageAt(site, now) === 'finished',
    )
    if (finished.length === 0) {
      if (states.length > 0) resources.harvests.set([])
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
    const next: SiteHarvest[] = []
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
      const step = gatherResource(
        prev,
        spec,
        world,
        now,
        coverageRadiusOf(site.building) ?? 0,
        claimed,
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
      time: readResource(Time),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const states = resources.sawmills.get()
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
        const stores: { readonly coord: TileCoord; readonly wood: number }[] = [
          ...(campSite === undefined ? [] : [{ coord: campSite.coord, wood: store.camp.wood }]),
          ...store.warehouses.map((warehouse) => ({
            coord: warehouse.coord,
            wood: warehouse.stock.wood,
          })),
        ]
        const source = pickWoodSource(site.coord, stores)
        if (source !== null) {
          const fromCamp = campSite !== undefined && sameCoord(source, campSite.coord)
          store = {
            ...store,
            camp: fromCamp
              ? { ...store.camp, wood: store.camp.wood - SAWMILL_FETCH_AMOUNT }
              : store.camp,
            warehouses: fromCamp
              ? store.warehouses
              : store.warehouses.map((warehouse) =>
                  sameCoord(warehouse.coord, source)
                    ? {
                        ...warehouse,
                        stock: {
                          ...warehouse.stock,
                          wood: warehouse.stock.wood - SAWMILL_FETCH_AMOUNT,
                        },
                      }
                    : warehouse,
                ),
          }
          work = { ...work, raw: work.raw + SAWMILL_FETCH_AMOUNT }
        }
      }
      next.push(stepTimber(work, now))
    }
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (!sameStates) resources.sawmills.set(next)
    if (store !== resources.storage.get()) resources.storage.set(store)
  },
)

/**
 * 仓库登记：每座落下的仓库在仓储表里留一条空库存，建成后就能收货。
 */
export const registerWarehouses = System(
  'Game/RegisterWarehouses',
  {
    resources: {
      sites: readResource(Sites),
      storage: writeResource(Storage),
    },
  },
  ({ resources }) => {
    const store = resources.storage.get()
    const missing = resources.sites
      .get()
      .filter((site) => site.building === 'warehouse')
      .filter(
        (site) =>
          !store.warehouses.some((warehouse) => sameCoord(warehouse.coord, site.coord)),
      )
    if (missing.length === 0) return
    resources.storage.set({
      ...store,
      warehouses: [
        ...store.warehouses,
        ...missing.map((site) => ({ coord: site.coord, stock: EMPTY_RESOURCES })),
      ],
    })
  },
)

/**
 * 上交：生产建筑攒够一车就派车去最近的仓储（基础营地或仓库）。
 *
 * 三个时刻（出发 / 到仓储 / 回到场里）都记在游戏秒上，画面按同一份时刻插值。
 * 发车时先扣场里的存量（记作在途），仓储塞不下的部分在结算那一 tick 退回场里。
 */
export const deliverResources = System(
  'Game/DeliverResources',
  {
    resources: {
      sites: readResource(Sites),
      harvests: writeResource(Harvests),
      plantations: writeResource(Plantations),
      sawmills: writeResource(Sawmills),
      carts: writeResource(Carts),
      storage: writeResource(Storage),
      roads: readResource(Roads),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      time: readResource(Time),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const store = resources.storage.get()
    const harvests = resources.harvests.get()
    const farms = resources.plantations.get()
    const mills = resources.sawmills.get()
    const carts = resources.carts.get()
    const campSite = sites.find((site) => isCampBuilding(site.building))
    let camp = store.camp
    let warehouses = store.warehouses

    let past = store.past
    let sampledAt = store.sampledAt
    let trends = store.trends
    /** 现在所有仓储的合计 */
    const aggregate = (): ResourceStock =>
      warehouses.reduce((stock, warehouse) => addStock(stock, warehouse.stock), camp)
    /** 仓储 + 场内 + 在途：趋势看这一份，送车 / 卸货不会误报 */
    const held = (): ResourceStock =>
      totalHeldResources(aggregate(), sites, harvests, farms, mills, carts)
    // 趋势:整点栅格上采样(和吃粮结算同拍),每过一个游戏小时判一次向
    if (now - sampledAt >= RESOURCE_TREND_GAME_SECONDS) {
      const current = held()
      const stepped = { ...trends }
      for (const kind of RESOURCE_KINDS) {
        stepped[kind] = trendStep(trends[kind], past[kind], current[kind])
      }
      trends = stepped
      past = current
      sampledAt = Math.floor(now / RESOURCE_TREND_GAME_SECONDS) * RESOURCE_TREND_GAME_SECONDS
    }

    /** 把一车放进目的地；交回塞不下的部分（目的地找不到时原样交回） */
    const deposit = (dest: TileCoord, kind: ResourceKind, amount: number): number => {
      if (campSite !== undefined && sameCoord(dest, campSite.coord)) {
        const result = storeResource(camp, kind, amount, storageCapacityOf(campSite.building) ?? 0)
        camp = result.stock
        return amount - result.accepted
      }
      const index = warehouses.findIndex((warehouse) => sameCoord(warehouse.coord, dest))
      if (index < 0) return amount
      const result = storeResource(
        warehouses[index]!.stock,
        kind,
        amount,
        storageCapacityOf('warehouse') ?? 0,
      )
      warehouses = warehouses.map((warehouse, at) =>
        at === index ? { ...warehouse, stock: result.stock } : warehouse,
      )
      return amount - result.accepted
    }

    let nextHarvests = harvests
    let nextFarms = farms
    let nextMills = mills
    let nextCarts: CartTrip[] = []
    let cartsChanged = false
    for (const trip of carts) {
      let settled = trip
      if (!trip.delivered && now >= trip.arriveAt) {
        const leftover = deposit(trip.dest, trip.kind, trip.load)
        if (leftover > 0) {
          // 仓储塞不下：剩下的原样退回这座场里，不丢；可以超过自存上限，等下一车拉走
          nextHarvests = nextHarvests.map((harvest) =>
            sameCoord(harvest.camp, trip.camp)
              ? { ...harvest, stored: harvest.stored + leftover }
              : harvest,
          )
          nextFarms = nextFarms.map((farm) =>
            sameCoord(farm.coord, trip.camp)
              ? { ...farm, stored: farm.stored + leftover }
              : farm,
          )
          nextMills = nextMills.map((mill) =>
            sameCoord(mill.coord, trip.camp)
              ? { ...mill, stored: mill.stored + leftover }
              : mill,
          )
        }
        settled = { ...trip, delivered: true }
        cartsChanged = true
      }
      if (now < settled.backAt) nextCarts.push(settled)
      else cartsChanged = true
    }

    // 收货候选：建成的营地与仓库，营地在前、仓库按建造先后
    const options: StoreOption[] = []
    for (const site of sites) {
      if (stageAt(site, now) !== 'finished') continue
      const capacity = storageCapacityOf(site.building)
      if (capacity === null) continue
      const stock = isCampBuilding(site.building)
          ? camp
          : warehouses.find((warehouse) => sameCoord(warehouse.coord, site.coord))?.stock
      if (stock === undefined) continue
      options.push({ coord: site.coord, capacity, total: storageTotal(stock) })
    }

    const mapSeed = resources.grid.get().seed
    const hours = clockAt(now).hours
    if (options.length > 0) {
      const roads = resources.roads.get()
      const tiles = resources.tiles.get()
      // 发车候选：两族混在一起按随机序先到先得；空位把在途车的货预留掉，
      // 发车那一刻就扣、到货只是转成实账，多座场不会盯上同一格空位
      const candidates: {
        readonly camp: TileCoord
        readonly kind: ResourceKind
        readonly from: TileCoord
      }[] = []
      for (const harvest of nextHarvests) {
        const site = sites.find((camp) => sameCoord(camp.coord, harvest.camp))
        if (site === undefined) continue
        const spec = GATHER_SPECS[site.building]
        if (spec === undefined) continue
        // 暂停 / 没工人 / 不在工作时段：不再发新车；已经在路上的照常送完
        if (site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        // 发车门槛在 CART_LOAD..CART_LOAD+2 里随机挑；存量攒过头就直接发
        if (harvest.stored < (harvest.sendAt ?? CART_LOAD)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, harvest.camp))) continue
        // 渔场立在水上：运距按岸边那格算
        candidates.push({
          camp: harvest.camp,
          kind: spec.resource,
          from: accessTileOf(harvest.camp, site.building, tiles),
        })
      }
      for (const farm of nextFarms) {
        const site = sites.find((entry) => sameCoord(entry.coord, farm.coord))
        if (site === undefined || site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        if (farm.stored < (farm.sendAt ?? CART_LOAD)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, farm.coord))) continue
        candidates.push({
          camp: farm.coord,
          kind: 'food',
          from: accessTileOf(farm.coord, 'plantation', tiles),
        })
      }
      for (const mill of nextMills) {
        const site = sites.find((entry) => sameCoord(entry.coord, mill.coord))
        if (site === undefined || site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        if (mill.stored < (mill.sendAt ?? CART_LOAD)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, mill.coord))) continue
        candidates.push({
          camp: mill.coord,
          kind: 'plank',
          from: accessTileOf(mill.coord, 'sawmill', tiles),
        })
      }
      for (const candidate of cartQueueOrder(mapSeed, now, candidates)) {
        const dest = pickStoreForCart(
          storeOptionsWithInFlight(options, nextCarts),
          CART_LOAD,
          (to) => {
            const route = routeBetween(candidate.from, to, roads, tiles, false)
            return routeEdges(route, candidate.from, to)
          },
        )
        if (dest === null) continue
        const route = routeBetween(candidate.from, dest.coord, roads, tiles, false)
        const edges = routeEdges(route, candidate.from, dest.coord)
        nextCarts = [
          ...nextCarts,
          startCartTrip(candidate.camp, dest.coord, candidate.kind, CART_LOAD, now, edges),
        ]
        // 场里扣一车、重抽下一车门槛（两族同构，按坐标各归各）
        nextHarvests = nextHarvests.map((state) =>
          sameCoord(state.camp, candidate.camp)
            ? {
                ...state,
                stored: state.stored - CART_LOAD,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp),
              }
            : state,
        )
        nextFarms = nextFarms.map((state) =>
          sameCoord(state.coord, candidate.camp)
            ? {
                ...state,
                stored: state.stored - CART_LOAD,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp),
              }
            : state,
        )
        nextMills = nextMills.map((state) =>
          sameCoord(state.coord, candidate.camp)
            ? {
                ...state,
                stored: state.stored - CART_LOAD,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp),
              }
            : state,
        )
        cartsChanged = true
      }
    }

    if (cartsChanged) resources.carts.set(nextCarts)
    if (nextHarvests !== harvests) resources.harvests.set(nextHarvests)
    if (nextFarms !== farms) resources.plantations.set(nextFarms)
    if (nextMills !== mills) resources.sawmills.set(nextMills)
    if (
      camp !== store.camp ||
      warehouses !== store.warehouses ||
      past !== store.past ||
      sampledAt !== store.sampledAt ||
      trends !== store.trends
    ) {
      resources.storage.set({ camp, warehouses, past, sampledAt, trends })
    }
  },
)

/**
 * 人口消耗：每小时结算一次，排在送货之后，同一 tick 到货的食物先入库。
 *
 * 食物 / 鱼按仓储余量加权抽：平时每人 1/12 份、冬天 1/8 份；冬天另按每人 1/8 份扣木材。
 * 建筑日常维护每座每天 1 点木柴、每两座向上取整 1 点石头，同节拍按小时摊扣，扣到 0 为止。
 * 库存不够就少扣、记缺口；经验按缺口记事（`core/experience.ts`），同一个小时节拍顺带结算。
 */
export const consumeResources = System(
  'Game/ConsumeResources',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      sites: readResource(Sites),
      villagers: readResource(Villagers),
      storage: writeResource(Storage),
      consumption: writeResource(Consumption),
      experience: writeResource(Experience),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const state = resources.consumption.get()
    const dueEnd =
      Math.floor(now / VILLAGER_MEAL_SETTLE_GAME_SECONDS) * VILLAGER_MEAL_SETTLE_GAME_SECONDS
    if (dueEnd <= state.lastMealAt) return

    const store = resources.storage.get()
    const people = resources.villagers.get().length
    const sites = resources.sites.get()
    let aggregate = store.warehouses.reduce(
      (total, warehouse) => addStock(total, warehouse.stock),
      store.camp,
    )
    let last = state.last
    let lastAt = state.lastMealAt
    let experience = resources.experience.get()
    let eatenFood = 0
    let eatenFish = 0
    let eatenWood = 0
    let upkeepWood = 0
    let upkeepStone = 0

    /** 平时的口粮份数；冬天吃得快，柴火按自己那一份（`VILLAGER_FUEL_GAME_SECONDS`） */
    const share = VILLAGER_MEAL_SETTLE_GAME_SECONDS / VILLAGER_MEAL_GAME_SECONDS
    const winterShare = VILLAGER_MEAL_SETTLE_GAME_SECONDS / VILLAGER_WINTER_MEAL_GAME_SECONDS
    const fuelShare = VILLAGER_MEAL_SETTLE_GAME_SECONDS / VILLAGER_FUEL_GAME_SECONDS
    const upkeepShare = VILLAGER_MEAL_SETTLE_GAME_SECONDS / DAY_GAME_SECONDS
    for (
      let at = state.lastMealAt + VILLAGER_MEAL_SETTLE_GAME_SECONDS;
      at <= dueEnd;
      at += VILLAGER_MEAL_SETTLE_GAME_SECONDS
    ) {
      const winter = isFrozenSeason(calendarAt(at).season)
      const result = consumeCycle(
        aggregate,
        people,
        winter,
        mealRng(resources.grid.get().seed, Math.floor(at / VILLAGER_MEAL_SETTLE_GAME_SECONDS)),
        winter ? winterShare : share,
        fuelShare,
      )
      aggregate = result.stock
      eatenFood += result.tally.food
      eatenFish += result.tally.fish
      eatenWood += result.tally.wood

      // 建筑日常维护：每天的量摊到每小时，只数已经建成的
      const upkeep = upkeepCostOf(
        sites.filter((site) => stageAt(site, at) === 'finished').length,
      )
      const payWood = Math.min(upkeep.wood * upkeepShare, aggregate.wood)
      const payStone = Math.min(upkeep.stone * upkeepShare, aggregate.stone)
      aggregate = { ...aggregate, wood: aggregate.wood - payWood, stone: aggregate.stone - payStone }
      upkeepWood += payWood
      upkeepStone += payStone

      // 经验：断粮 = 饭没吃足；维护欠费 = 木柴与石头都拿不出（有木柴能扣就不算）
      const starved = result.tally.unfed > 1e-6
      const upkeepShort = upkeep.wood + upkeep.stone > 0 && payWood === 0 && payStone === 0
      experience = settleExperienceHour(experience, { starved, upkeepShort }, at)

      last = { at, ...result.tally }
      lastAt = at
    }

    const costs: ResourceCost[] = []
    if (eatenFood > 0) costs.push({ kind: 'food', amount: eatenFood })
    if (eatenFish > 0) costs.push({ kind: 'fish', amount: eatenFish })
    if (eatenWood + upkeepWood > 0) {
      costs.push({ kind: 'wood', amount: eatenWood + upkeepWood })
    }
    if (upkeepStone > 0) costs.push({ kind: 'stone', amount: upkeepStone })
    const paid =
      costs.length === 0
        ? null
        : spendResources(
            [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)],
            costs,
          )
    // 合计是按同一份库存扣出来的，付不起只可能是接线错了；先不推进，下一帧重试
    if (costs.length > 0 && paid === null) return
    if (paid !== null) {
      resources.storage.set({
        ...store,
        camp: paid[0]!,
        warehouses: store.warehouses.map((warehouse, index) => ({
          ...warehouse,
          stock: paid[index + 1]!,
        })),
      })
    }
    if (experience !== resources.experience.get()) resources.experience.set(experience)
    resources.consumption.set({ lastMealAt: lastAt, last })
  },
)

export const gameSchedule = schedule(
  advanceTime,
  fishRecovery,
  placeBuilding,
  setSitePause,
  upgradeCamp,
  growPopulation,
  assignJobs,
  growPlantations,
  gatherResources,
  processTimber,
  registerWarehouses,
  deliverResources,
  consumeResources,
)
