/**
 * 住址工具架与仓库送货：每日 03:00 随机损耗，9:00~18:00 每个整点仓库派车补货。
 *
 * 派车当场从该仓库库存扣货并记入住址架；小车按时刻表逐户停 30 分钟再回仓，
 * 只是占位动画。小车没回仓前同一仓库不派下一趟；多仓库按落位顺序依次补缺口。
 */
import { System, readResource, writeResource } from '@src/ecs'
import {
  DAY_GAME_SECONDS,
  HOME_LUXURY_AGE,
  HOME_SUPPLY_CAPACITY,
  WAREHOUSE_DISPATCH_END_HOUR,
  WAREHOUSE_DISPATCH_START_HOUR,
} from '@src/game/core/balance'
import { isHomeBuilding, stageAt } from '@src/game/core/construction'
import { clockAt } from '@src/game/core/gameTime'
import { hexDistance, sameCoord } from '@src/game/core/hex/coords'
import { CART_EDGE_GAME_SECONDS } from '@src/game/core/hex/delivery'
import {
  routeBetween,
  routeEdges,
  routeTravelSeconds,
  stoneRoadsOf,
} from '@src/game/core/hex/roads'
import {
  decayHomeSupply,
  emptyHomeSupply,
  fillHomeSupply,
  homeSupplyDecayAt,
  homeSupplyTotal,
  scheduleHomeCartTrip,
  withinDeliveryRadius,
  type HomeCartLegInput,
  type HomeDeliverKind,
  type HomeSupply,
  type SupplyState,
} from '@src/game/core/supplies'
import { Grid, Experience, Roads, Sites, Storage, Supplies, Tech, Tiles, Time } from '@src/game/world/schema'

const ZERO_TAKEN: Readonly<Record<HomeDeliverKind, number>> = {
  plank: 0,
  brick: 0,
  tools: 0,
  cloth: 0,
}

export const settleSupplies = System(
  'Game/SettleSupplies',
  {
    resources: {
      grid: readResource(Grid),
      tiles: readResource(Tiles),
      roads: readResource(Roads),
      time: readResource(Time),
      sites: readResource(Sites),
      storage: writeResource(Storage),
      supplies: writeResource(Supplies),
      tech: readResource(Tech),
      experience: readResource(Experience),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const grid = resources.grid.get()
    const state = resources.supplies.get()
    const age = resources.experience.get().state.age
    // 工具架 AGE III 起开启：AGE I / II 不送货不损耗，存量也清零（加成恒 1.0）
    if (age < 3) {
      if (
        state.carts.length > 0 ||
        state.homes.some((home) => homeSupplyTotal(home) > 0 || home.cloth > 0)
      ) {
        resources.supplies.set({
          ...state,
          homes: state.homes.map((home) => emptyHomeSupply(home.coord)),
          carts: [],
        })
      }
      return
    }
    const stoneRoads = stoneRoadsOf(resources.tech.get()?.owned)
    let homes = state.homes
    let carts = state.carts
    let lastDecayDay = state.lastDecayDay
    let lastCheckHour = state.lastCheckHour
    let stores = resources.storage.get()
    let storageChanged = false

    // 1. 收车：回到仓库的趟次移除
    const activeCarts = carts.filter((trip) => trip.backAt > now)
    if (activeCarts.length !== carts.length) carts = activeCarts

    // 2. 对齐住址架：建成即登记空架；非居住建筑 / 已不在的条目清掉（升级换格子坐标不变，沿用原架）
    const finishedHomes = sites.filter(
      (site) => isHomeBuilding(site.building) && stageAt(site, now) === 'finished',
    )
    const syncedHomes = finishedHomes.map(
      (site) =>
        homes.find((supply) => sameCoord(supply.coord, site.coord)) ?? emptyHomeSupply(site.coord),
    )
    const homesSynced =
      syncedHomes.length !== homes.length ||
      syncedHomes.some((supply, index) => supply !== homes[index])
    if (homesSynced) homes = syncedHomes
    // 享受料 AGE IV 起：不到纪元不送 cloth、存量清零（心情增量恒 0）
    if (age < HOME_LUXURY_AGE && homes.some((home) => home.cloth > 0)) {
      homes = homes.map((home) => (home.cloth > 0 ? { ...home, cloth: 0 } : home))
    }

    // 3. 每日 03:00 损耗：按天去重，不足 2 件全损
    const day = Math.floor(now / DAY_GAME_SECONDS)
    if (now >= homeSupplyDecayAt(day) && lastDecayDay < day) {
      homes = homes.map((supply) => decayHomeSupply(supply, grid.seed, day))
      lastDecayDay = day
    }

    // 4. 9:00~18:00 整点检查（18:00 是当天最后一次，之后休息）
    const hourBucket = Math.floor(now / 3600)
    const clockHour = clockAt(now).hours
    if (
      clockHour >= WAREHOUSE_DISPATCH_START_HOUR &&
      clockHour <= WAREHOUSE_DISPATCH_END_HOUR &&
      hourBucket !== lastCheckHour
    ) {
      lastCheckHour = hourBucket
      const tiles = resources.tiles.get()
      const roads = resources.roads.get()
      for (const site of sites) {
        if (site.building !== 'warehouse' || stageAt(site, now) !== 'finished') continue
        if (carts.some((trip) => sameCoord(trip.warehouse, site.coord))) continue
        const warehouseIndex = stores.warehouses.findIndex((warehouse) =>
          sameCoord(warehouse.coord, site.coord),
        )
        if (warehouseIndex < 0) continue
        const warehouse = stores.warehouses[warehouseIndex]!
        const available: Record<HomeDeliverKind, number> = {
          plank: warehouse.stock.plank,
          brick: warehouse.stock.brick,
          tools: warehouse.stock.tools,
          cloth: age >= HOME_LUXURY_AGE ? warehouse.stock.cloth : 0,
        }
        if (available.plank + available.brick + available.tools + available.cloth < 1) continue
        const targets = homes
          .filter(
            (supply) =>
              homeSupplyTotal(supply) < HOME_SUPPLY_CAPACITY ||
              (age >= HOME_LUXURY_AGE && supply.cloth < HOME_SUPPLY_CAPACITY),
          )
          .filter((supply) => withinDeliveryRadius(site.coord, supply.coord))
          .filter(
            (supply) => routeBetween(site.coord, supply.coord, roads, tiles, false).length > 0,
          )
          .map((supply) => ({
            supply,
            distance: hexDistance(site.coord, supply.coord),
          }))
          .sort(
            (a, b) =>
              a.distance - b.distance ||
              a.supply.coord.row - b.supply.coord.row ||
              a.supply.coord.col - b.supply.coord.col,
          )
        if (targets.length === 0) continue

        const remaining: Record<HomeDeliverKind, number> = { ...available }
        const taken: Record<HomeDeliverKind, number> = { ...ZERO_TAKEN }
        const stops: HomeSupply[] = []
        for (const target of targets) {
          if (remaining.plank + remaining.brick + remaining.tools + remaining.cloth < 1) break
          const result = fillHomeSupply(target.supply, remaining)
          const sent =
            result.taken.plank + result.taken.brick + result.taken.tools + result.taken.cloth
          if (sent <= 0) continue
          remaining.plank -= result.taken.plank
          remaining.brick -= result.taken.brick
          remaining.tools -= result.taken.tools
          remaining.cloth -= result.taken.cloth
          taken.plank += result.taken.plank
          taken.brick += result.taken.brick
          taken.tools += result.taken.tools
          taken.cloth += result.taken.cloth
          homes = homes.map((supply) =>
            sameCoord(supply.coord, result.supply.coord) ? result.supply : supply,
          )
          stops.push(result.supply)
        }
        if (stops.length === 0) continue

        stores = {
          ...stores,
          warehouses: stores.warehouses.map((entry, index) =>
            index === warehouseIndex
              ? {
                  ...entry,
                  stock: {
                    ...entry.stock,
                    plank: entry.stock.plank - taken.plank,
                    brick: entry.stock.brick - taken.brick,
                    tools: entry.stock.tools - taken.tools,
                    cloth: entry.stock.cloth - taken.cloth,
                  },
                }
              : entry,
          ),
        }
        storageChanged = true

        const legs: HomeCartLegInput[] = []
        let previous = site.coord
        for (const home of stops) {
          const route = routeBetween(previous, home.coord, roads, tiles, true)
          legs.push({
            coord: home.coord,
            edges: routeEdges(route, previous, home.coord),
            travelSeconds: routeTravelSeconds(
              route,
              previous,
              home.coord,
              roads,
              CART_EDGE_GAME_SECONDS,
              stoneRoads,
            ),
          })
          previous = home.coord
        }
        const backRoute = routeBetween(previous, site.coord, roads, tiles, true)
        const returnEdges = routeEdges(backRoute, previous, site.coord)
        const returnTravelSeconds = routeTravelSeconds(
          backRoute,
          previous,
          site.coord,
          roads,
          CART_EDGE_GAME_SECONDS,
          stoneRoads,
        )
        carts = [
          ...carts,
          scheduleHomeCartTrip(site.coord, legs, returnEdges, now, returnTravelSeconds),
        ]
      }
    }

    const suppliesChanged =
      homes !== state.homes ||
      carts !== state.carts ||
      lastDecayDay !== state.lastDecayDay ||
      lastCheckHour !== state.lastCheckHour
    if (suppliesChanged) {
      const next: SupplyState = { homes, carts, lastDecayDay, lastCheckHour }
      resources.supplies.set(next)
    }
    if (storageChanged) resources.storage.set(stores)
  },
)
