/**
 * 存档 → 初始世界值：旧档补字段、按规则重挑出现点、补路。
 *
 * 只做投影，不碰 Runtime；地形与格子表由调用方先建好。
 */
import {
  DEFAULT_PLANTATION_CROP,
  DEFAULT_RESOURCES,
  TRADE_SPECS,
  VILLAGER_MEAL_SETTLE_GAME_SECONDS,
} from '@src/game/core/balance'
import type { BuildSite } from '@src/game/core/construction'
import type { PlantationFarm } from '@src/game/core/farm'
import { isHomeBuilding, stageAt } from '@src/game/core/construction'
import { restoreSupplyState, type SupplyState } from '@src/game/core/supplies'
import type { TileCoord } from '@src/game/core/hex/coords'
import { caravanPostOf } from '@src/game/core/hex/caravanPost'
import type { MapShape } from '@src/game/core/hex/mapShape'
import { shortestWalk } from '@src/game/core/hex/reach'
import { roadTo, withLinks } from '@src/game/core/hex/roads'
import type { TileMap } from '@src/game/core/hex/tiles'
import { addStock, EMPTY_RESOURCES, FLAT_TRENDS, type ResourceStock } from '@src/game/core/resources'
import type { GameSave } from '@src/game/core/save'
import { orderPoolOf, tradeOrdersOf } from '@src/game/core/trade'
import type {
  CaravanPostSpot,
  OrdersState,
  StoreState,
  TechState,
} from '@src/game/world/schema'

const EMPTY_ORDERS: OrdersState = { orders: [], done: [] }

export interface RestoreInput {
  readonly saved: GameSave | undefined
  readonly resources: ResourceStock | undefined
  readonly startSeconds: number
  readonly grid: MapShape
  readonly tiles: TileMap
}

export interface RestoredWorld {
  readonly sites: readonly BuildSite[]
  readonly market: TileCoord | null
  readonly plantations: readonly PlantationFarm[]
  readonly fields: readonly TileCoord[]
  readonly post: CaravanPostSpot | null
  readonly tech: TechState | null
  readonly roads: GameSave['roads']
  readonly lastMealAt: number
  readonly storage: StoreState
  readonly stock: ResourceStock
  readonly orders: OrdersState
  readonly supplies: SupplyState
}

export function restoreWorld({
  saved,
  resources,
  startSeconds,
  grid,
  tiles,
}: RestoreInput): RestoredWorld {
  /** 载入的工地：暂停 / 附属格是后加的字段，旧档没有按未暂停 / 单附格归一 */
  const sites: readonly BuildSite[] =
    saved === undefined
      ? []
      : saved.sites.map((site) => {
          const legacy = site as BuildSite & { readonly annex?: TileCoord }
          const { annex, ...rest } = legacy
          const annexes =
            site.annexes ?? (annex === undefined ? undefined : [annex])
          return {
            ...rest,
            paused: site.paused ?? false,
            ...(annexes === undefined ? {} : { annexes }),
          }
        })
  const market = sites.find((site) => site.building === 'market')?.coord ?? null
  /** 载入的种植园：作物是 0.2.13-1 加的字段，旧档没有它，按莓果读 */
  const plantations: readonly PlantationFarm[] = (saved?.plantations ?? []).map((farm) => ({
    ...farm,
    crop: farm.crop ?? DEFAULT_PLANTATION_CROP,
    fields: farm.fields.map((field) => ({
      ...field,
      crop: field.crop ?? DEFAULT_PLANTATION_CROP,
    })),
  }))
  const fields = plantations.flatMap((farm) => farm.order)
  /** 出现点记录：0.2.7-2 的旧档只有格子，补一个落成时刻；没带、或档里的格子走不到市场，照规则给有市场的档重挑一个 */
  const post = ((): CaravanPostSpot | null => {
    const savedPost = saved?.caravanPost
    const spot: CaravanPostSpot | null =
      savedPost === undefined || savedPost === null
        ? null
        : 'coord' in savedPost
          ? savedPost
          : { coord: savedPost, placedAt: startSeconds }
    if (market === null) return spot
    if (spot !== null && shortestWalk(spot.coord, [market], tiles).length > 0) return spot
    const picked = caravanPostOf(grid.cells, tiles, sites, market, fields)
    return picked === null ? spot : { coord: picked, placedAt: spot?.placedAt ?? startSeconds }
  })()
  /** 科技：新档直接读；0.2.10-2 的旧档只有 `tax`，读成已买 Taxation */
  const tech: TechState | null =
    saved?.tech ?? (saved?.tax ? { owned: ['tax'], lastTaxAt: saved.tax.lastTaxAt } : null)
  /** 老档的出现点还没通路：补一条直通市场的（已经通了 `roadTo` 交回空，旧路段不动） */
  const roads =
    post !== null && market !== null
      ? withLinks(
          saved?.roads ?? [],
          roadTo(post.coord, { roads: [], sites: [market] }, tiles),
        )
      : (saved?.roads ?? [])
  const lastMealAt =
    Math.floor(startSeconds / VILLAGER_MEAL_SETTLE_GAME_SECONDS) *
    VILLAGER_MEAL_SETTLE_GAME_SECONDS
  /** 载入的仓储：趋势快照是后加的，旧档补一份平的；存量缺的资源键补 0 */
  const storage: StoreState =
    saved === undefined
      ? {
          camp: resources ?? DEFAULT_RESOURCES,
          warehouses: [],
          past: resources ?? DEFAULT_RESOURCES,
          sampledAt: startSeconds,
          trends: FLAT_TRENDS,
        }
      : {
          ...saved.storage,
          camp: { ...EMPTY_RESOURCES, ...saved.storage.camp },
          warehouses: saved.storage.warehouses.map((entry) => ({
            ...entry,
            building: entry.building ?? 'warehouse',
            stock: { ...EMPTY_RESOURCES, ...entry.stock },
          })),
          past: { ...EMPTY_RESOURCES, ...saved.storage.past },
          trends: { ...FLAT_TRENDS, ...saved.storage.trends },
        }
  /** 镇上仓储合计：订单进池判定用 */
  const stock = storage.warehouses.reduce(
    (sum, warehouse) => addStock(sum, warehouse.stock),
    storage.camp,
  )
  /** 订单是后加的：旧档没这一项按没摇过读；行程在但没订单的（中途读档）按当时镇况补摇一次 */
  const orders: OrdersState =
    saved?.orders === undefined
      ? saved?.caravanTrip == null
        ? EMPTY_ORDERS
        : {
            orders: tradeOrdersOf(
              orderPoolOf(TRADE_SPECS, sites, stock, startSeconds),
              TRADE_SPECS,
              grid.seed,
              saved.caravanTrip.year,
            ),
            done: [],
          }
      : { ...EMPTY_ORDERS, ...saved.orders }
  const state: SupplyState = restoreSupplyState(
    saved?.supplies,
    sites
      .filter((site) => isHomeBuilding(site.building) && stageAt(site, startSeconds) === 'finished')
      .map((site) => site.coord),
    startSeconds,
  )
  return {
    sites,
    market,
    plantations,
    fields,
    post,
    tech,
    roads,
    lastMealAt,
    storage,
    stock,
    orders,
    supplies: state,
  }
}
