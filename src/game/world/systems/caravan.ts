/**
 * 商队来访：出场时刻一到就把行程建出来（年、落脚格、路线一次定死），走完整场再清掉。
 * 走到哪一步不在这儿算 —— 那是 `core/caravan.ts` 按时刻现算的读数。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { TRADE_SPECS } from '@src/game/core/balance'
import {
  caravanEndAt,
  caravanRestTileOf,
  caravanStartAt,
  type CaravanTrip,
} from '@src/game/core/caravan'
import { calendarAt } from '@src/game/core/gameTime'
import { shortestWalk } from '@src/game/core/hex/reach'
import { addStock } from '@src/game/core/resources'
import { orderPoolOf, tradeOrdersOf } from '@src/game/core/trade'
import {
  Caravan,
  CaravanPost,
  Grid,
  Orders,
  Plantations,
  Sites,
  Storage,
  Tiles,
  Time,
} from '@src/game/world/schema'

export const updateCaravan = System(
  'Game/UpdateCaravan',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      tiles: readResource(Tiles),
      sites: readResource(Sites),
      plantations: readResource(Plantations),
      caravanPost: readResource(CaravanPost),
      storage: readResource(Storage),
      caravan: writeResource(Caravan),
      orders: writeResource(Orders),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const trip = resources.caravan.get()
    // 走完回程（或去年留下的）就清掉：空窗里地图上没有商队，订单也跟着了结
    if (trip !== null && now >= caravanEndAt(trip)) {
      resources.caravan.set(null)
      resources.orders.set({ orders: [], done: [] })
    }
    const post = resources.caravanPost.get()
    if (post === null) return
    const sites = resources.sites.get()
    const market = sites.find((site) => site.building === 'market')
    if (market === undefined) return
    const year = calendarAt(now).year
    const startAt = caravanStartAt(year, post.placedAt)
    if (startAt === null || now < startAt) return
    // 今年的行程建过就不再动：落脚格与路线定死，砍树采石都不改道
    const current = resources.caravan.get()
    if (current !== null && current.year === year) return
    // 田可能长到市场六邻里；二环还可能碰到工地或旗标，都不落脚
    const taken = [
      ...resources.plantations.get().flatMap((farm) => farm.order),
      post.coord,
    ]
    const target = caravanRestTileOf(
      market.coord,
      resources.tiles.get(),
      resources.grid.get().seed,
      year,
      taken,
      sites,
    )
    if (target === null) return
    const route = shortestWalk(post.coord, [target], resources.tiles.get())
    if (route.length === 0) return
    const created: CaravanTrip = { year, startAt, target, route }
    // 已经走完的别再建：过了回程终点还建，清了又建会每帧翻状态
    if (now >= caravanEndAt(created)) return
    resources.caravan.set(created)
    // 到场摇订单：按当时的池子（产得出或有货）两两成单，一次定死，走完作废
    const store = resources.storage.get()
    const stock = store.warehouses.reduce((sum, warehouse) => addStock(sum, warehouse.stock), store.camp)
    resources.orders.set({
      orders: tradeOrdersOf(
        orderPoolOf(TRADE_SPECS, sites, stock, now),
        TRADE_SPECS,
        resources.grid.get().seed,
        year,
      ),
      done: [],
    })
  },
)
