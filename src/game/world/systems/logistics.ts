/**
 * 仓储与送货：仓库登记空库存，生产建筑攒够一车就派车往返。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { cartLoadOf, ROAD_SHORTCUT_MAX_LENGTH, workHoursOf } from '@src/game/core/balance'
import { isCampBuilding, stageAt, storageCapacityOf } from '@src/game/core/construction'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { clockAt, isWorkHour } from '@src/game/core/gameTime'
import {
  CART_EDGE_GAME_SECONDS,
  cartDepartThreshold,
  cartQueueOrder,
  pickStoreForCart,
  RESOURCE_TREND_GAME_SECONDS,
  startCartTrip,
  storeOptionsWithInFlight,
  type CartTrip,
  type StoreOption,
} from '@src/game/core/hex/delivery'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { GATHER_SPECS } from '@src/game/core/hex/harvest'
import {
  routeBetween,
  routeEdges,
  routeTravelSeconds,
  shortcutOf,
  stoneRoadsOf,
  withLinks,
} from '@src/game/core/hex/roads'
import {
  addStock,
  EMPTY_RESOURCES,
  RESOURCE_KINDS,
  storageTotal,
  storeResource,
  trendStep,
  type ResourceKind,
  type ResourceStock,
} from '@src/game/core/resources'
import { totalHeldResources } from '@src/game/core/trend'
import {
  BrickKilns,
  Carts,
  Chronicle,
  Grid,
  Harvests,
  Plantations,
  Roads,
  Sawmills,
  Sites,
  Smokehouses,
  Storage,
  Tech,
  Tiles,
  Time,
  Workshops,
} from '@src/game/world/schema'


/**
 * 仓储登记：每座能收货的建筑（仓库 / 迁移者营地）在仓储表里留一条空库存，建成后就能收货。
 * 营地那份在 `store.camp`，不进这张表。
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
      .filter((site) => storageCapacityOf(site.building) !== null && !isCampBuilding(site.building))
      .filter(
        (site) =>
          !store.warehouses.some((warehouse) => sameCoord(warehouse.coord, site.coord)),
      )
    if (missing.length === 0) return
    resources.storage.set({
      ...store,
      warehouses: [
        ...store.warehouses,
        ...missing.map((site) => ({
          coord: site.coord,
          building: site.building,
          stock: EMPTY_RESOURCES,
        })),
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
      smokehouses: writeResource(Smokehouses),
      brickKilns: writeResource(BrickKilns),
      workshops: writeResource(Workshops),
      carts: writeResource(Carts),
      storage: writeResource(Storage),
      roads: writeResource(Roads),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      time: readResource(Time),
      tech: readResource(Tech),
      chronicle: writeResource(Chronicle),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const stoneRoads = stoneRoadsOf(resources.tech.get()?.owned)
    const sites = resources.sites.get()
    const store = resources.storage.get()
    const harvests = resources.harvests.get()
    const farms = resources.plantations.get()
    const mills = resources.sawmills.get()
    const shops = resources.smokehouses.get()
    const kilns = resources.brickKilns.get()
    const forges = resources.workshops.get()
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
      totalHeldResources(aggregate(), sites, harvests, farms, mills, shops, kilns, forges, carts)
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
        storageCapacityOf(warehouses[index]!.building) ?? 0,
      )
      warehouses = warehouses.map((warehouse, at) =>
        at === index ? { ...warehouse, stock: result.stock } : warehouse,
      )
      return amount - result.accepted
    }

    let nextHarvests = harvests
    let nextFarms = farms
    let nextMills = mills
    let nextShops = shops
    let nextKilns = kilns
    let nextForges = forges
    let nextCarts: CartTrip[] = []
    let cartsChanged = false
    /** 这一帧卸了车的趟数，记进镇志 */
    let delivered = 0
    for (const trip of carts) {
      let settled = trip
      if (!trip.delivered && now >= trip.arriveAt) {
        delivered += 1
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
          nextShops = nextShops.map((shop) =>
            sameCoord(shop.coord, trip.camp)
              ? { ...shop, stored: shop.stored + leftover }
              : shop,
          )
          nextKilns = nextKilns.map((kiln) =>
            sameCoord(kiln.coord, trip.camp)
              ? { ...kiln, stored: kiln.stored + leftover }
              : kiln,
          )
          nextForges = nextForges.map((forge) =>
            sameCoord(forge.coord, trip.camp)
              ? { ...forge, stored: forge.stored + leftover }
              : forge,
          )
        }
        settled = { ...trip, delivered: true }
        cartsChanged = true
      }
      if (now < settled.backAt) nextCarts.push(settled)
      else cartsChanged = true
    }

    // 收货候选：建成的营地与各仓储节点，营地在前、其余按建造先后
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
    // 发车时踩的近道沿着这一趟累积：后面的车按已变短的路网比价
    const roadsBefore = resources.roads.get()
    let roads = roadsBefore
    if (options.length > 0) {
      const tiles = resources.tiles.get()
      // 发车候选：两族混在一起按随机序先到先得；空位把在途车的货预留掉，
      // 发车那一刻就扣、到货只是转成实账，多座场不会盯上同一格空位
      const candidates: {
        readonly camp: TileCoord
        readonly kind: ResourceKind
        readonly from: TileCoord
        /** 这辆车装多少点：种植园的车比采集场大 */
        readonly load: number
      }[] = []
      for (const harvest of nextHarvests) {
        const site = sites.find((camp) => sameCoord(camp.coord, harvest.camp))
        if (site === undefined) continue
        const spec = GATHER_SPECS[site.building]
        if (spec === undefined) continue
        // 暂停 / 没工人 / 不在工作时段：不再发新车；已经在路上的照常送完
        if (site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        const load = cartLoadOf(site.building)
        // 发车门槛在一车..一车+2 里随机挑；存量攒过头就直接发
        if (harvest.stored < Math.max(harvest.sendAt ?? load, load)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, harvest.camp))) continue
        // 渔场立在水上：运距按岸边那格算
        candidates.push({
          camp: harvest.camp,
          kind: spec.resource,
          from: accessTileOf(harvest.camp, site.building, tiles),
          load,
        })
      }
      for (const farm of nextFarms) {
        const site = sites.find((entry) => sameCoord(entry.coord, farm.coord))
        if (site === undefined || site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        const load = cartLoadOf(site.building)
        // 旧档的 sendAt 按 10 点存，按现在的车容量抬回来
        if (farm.stored < Math.max(farm.sendAt ?? load, load)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, farm.coord))) continue
        candidates.push({
          camp: farm.coord,
          kind: 'food',
          from: accessTileOf(farm.coord, 'plantation', tiles),
          load,
        })
      }
      for (const mill of nextMills) {
        const site = sites.find((entry) => sameCoord(entry.coord, mill.coord))
        if (site === undefined || site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        const load = cartLoadOf(site.building)
        if (mill.stored < Math.max(mill.sendAt ?? load, load)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, mill.coord))) continue
        candidates.push({
          camp: mill.coord,
          kind: 'plank',
          from: accessTileOf(mill.coord, 'sawmill', tiles),
          load,
        })
      }
      for (const shop of nextShops) {
        const site = sites.find((entry) => sameCoord(entry.coord, shop.coord))
        if (site === undefined || site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        const load = cartLoadOf(site.building)
        if (shop.stored < Math.max(shop.sendAt ?? load, load)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, shop.coord))) continue
        candidates.push({
          camp: shop.coord,
          kind: 'smoked-fish',
          from: accessTileOf(shop.coord, 'smokehouse', tiles),
          load,
        })
      }
      for (const kiln of nextKilns) {
        const site = sites.find((entry) => sameCoord(entry.coord, kiln.coord))
        if (site === undefined || site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        const load = cartLoadOf(site.building)
        if (kiln.stored < Math.max(kiln.sendAt ?? load, load)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, kiln.coord))) continue
        candidates.push({
          camp: kiln.coord,
          kind: 'brick',
          from: accessTileOf(kiln.coord, 'brick-kiln', tiles),
          load,
        })
      }
      for (const forge of nextForges) {
        const site = sites.find((entry) => sameCoord(entry.coord, forge.coord))
        if (site === undefined || site.paused || site.workers.length === 0) continue
        if (!isWorkHour(hours, workHoursOf(site.building))) continue
        const load = cartLoadOf(site.building)
        if (forge.stored < Math.max(forge.sendAt ?? load, load)) continue
        if (nextCarts.some((trip) => sameCoord(trip.camp, forge.coord))) continue
        candidates.push({
          camp: forge.coord,
          kind: 'tools',
          from: accessTileOf(forge.coord, 'workshop', tiles),
          load,
        })
      }
      for (const candidate of cartQueueOrder(mapSeed, now, candidates)) {
        const dest = pickStoreForCart(
          storeOptionsWithInFlight(options, nextCarts),
          candidate.load,
          (to) => {
            const route = routeBetween(candidate.from, to, roads, tiles, false)
            return routeEdges(route, candidate.from, to)
          },
        )
        if (dest === null) continue
        // 这一次跑的路明显绕就顺带踩一段近道：本趟行程也跟着变短；近道超过 10 段就不铺
        const shortcut = shortcutOf(candidate.from, dest.coord, roads, tiles, ROAD_SHORTCUT_MAX_LENGTH)
        if (shortcut.length > 1) roads = withLinks(roads, shortcut)
        const route = routeBetween(candidate.from, dest.coord, roads, tiles, false)
        const edges = routeEdges(route, candidate.from, dest.coord)
        const travel = routeTravelSeconds(
          route,
          candidate.from,
          dest.coord,
          roads,
          CART_EDGE_GAME_SECONDS,
          stoneRoads,
        )
        nextCarts = [
          ...nextCarts,
          startCartTrip(
            candidate.camp,
            dest.coord,
            candidate.kind,
            candidate.load,
            now,
            edges,
            travel,
          ),
        ]
        // 场里扣一车、重抽下一车门槛（两族同构，按坐标各归各）
        nextHarvests = nextHarvests.map((state) =>
          sameCoord(state.camp, candidate.camp)
            ? {
                ...state,
                stored: state.stored - candidate.load,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp, candidate.load),
              }
            : state,
        )
        nextFarms = nextFarms.map((state) =>
          sameCoord(state.coord, candidate.camp)
            ? {
                ...state,
                stored: state.stored - candidate.load,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp, candidate.load),
              }
            : state,
        )
        nextMills = nextMills.map((state) =>
          sameCoord(state.coord, candidate.camp)
            ? {
                ...state,
                stored: state.stored - candidate.load,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp, candidate.load),
              }
            : state,
        )
        nextShops = nextShops.map((state) =>
          sameCoord(state.coord, candidate.camp)
            ? {
                ...state,
                stored: state.stored - candidate.load,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp, candidate.load),
              }
            : state,
        )
        nextKilns = nextKilns.map((state) =>
          sameCoord(state.coord, candidate.camp)
            ? {
                ...state,
                stored: state.stored - candidate.load,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp, candidate.load),
              }
            : state,
        )
        nextForges = nextForges.map((state) =>
          sameCoord(state.coord, candidate.camp)
            ? {
                ...state,
                stored: state.stored - candidate.load,
                sendAt: cartDepartThreshold(mapSeed, now, candidate.camp, candidate.load),
              }
            : state,
        )
        cartsChanged = true
      }
    }

    if (cartsChanged) resources.carts.set(nextCarts)
    if (roads !== roadsBefore) resources.roads.set(roads)
    if (delivered > 0) {
      const chronicle = resources.chronicle.get()
      resources.chronicle.set({ ...chronicle, deliveries: chronicle.deliveries + delivered })
    }
    if (nextHarvests !== harvests) resources.harvests.set(nextHarvests)
    if (nextFarms !== farms) resources.plantations.set(nextFarms)
    if (nextMills !== mills) resources.sawmills.set(nextMills)
    if (nextShops !== shops) resources.smokehouses.set(nextShops)
    if (nextKilns !== kilns) resources.brickKilns.set(nextKilns)
    if (nextForges !== forges) resources.workshops.set(nextForges)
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
