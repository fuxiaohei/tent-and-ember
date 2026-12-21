/**
 * 一格的选择数据：纯函数，驱动层与测试共用。
 */
import {
  buildingSerialOf,
  coverageRadiusOf,
  isPausable,
  jobSlotsOf,
} from '@src/game/core/construction'
import { HOME_LUXURY_AGE, COMMUTE_HINT_GAME_SECONDS, VILLAGER_TILE_GAME_SECONDS, VILLAGER_WORK_WALK_MULTIPLIER, WAREHOUSE_DELIVERY_RADIUS } from '@src/game/core/balance'
import { calendarAt } from '@src/game/core/gameTime'
import { isFrozenSeason } from '@src/game/core/season'
import { routeBetween, routeEdges } from '@src/game/core/hex/roads'
import { hexDistance } from '@src/game/core/hex/coords'
import { isHomeBuilding } from '@src/game/core/construction'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { clamp } from '@src/game/core/math'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { tileResourcesOf, type TileResources } from '@src/game/core/hex/props'
import { stonePitPerHour } from '@src/game/core/hex/harvest'
import {
  isStoredResourceKind,
  resourceRowsOf,
  type ResourceKind,
} from '@src/game/core/resources'
import { homeSupplyAt, luxurySummaryOf, supplySummaryOf } from '@src/game/core/supplies'
import type { SelectionView, TileSelection } from './types'

/** 把采集目标已经采走的部分从这一格资源里扣掉：卡片显示的是目标格还剩多少 */
function depleteResources(
  resources: TileResources,
  kind: ResourceKind,
  remaining: number,
): TileResources {
  const left = (value: number): number => clamp(value, 0, remaining)
  if (kind === 'wood') return { ...resources, wood: left(resources.wood) }
  if (kind === 'stone') return { ...resources, stone: left(resources.stone) }
  // 采土场采黏土、采矿场采出金属：扣的是矿点余量
  if (kind === 'clay') return { ...resources, clay: left(resources.clay) }
  if (kind === 'metal') return { ...resources, iron: left(resources.iron) }
  return { ...resources, fish: { ...resources.fish, current: left(resources.fish.current) } }
}

/**
 * 一格的选择数据：驱动层与测试共用。
 *
 * 采集中（生产建筑的采集格）把已经采走的部分从那种资源里扣掉，并带上 `gathering`（等于采的是什么）；
 * `props` 里采完的格子树 / 石头已经没了，资源自然是 0。
 */
/** 要补料 / 收送货的建筑：居住族 + 加工族（原料 / 产品走仓库小车） */
const SUPPLY_BUILDINGS: readonly string[] = ['sawmill', 'smokehouse', 'brick-kiln', 'workshop', 'loom']
function needsSupply(building: string): boolean {
  return isHomeBuilding(building as BuildingId) || SUPPLY_BUILDINGS.includes(building)
}

/** 48 格内有没有建成仓库：没有则补料 / 送仓不生效（现有规则），提示本地建仓 */
function coveredByWarehouse(coord: TileCoord, view: SelectionView): boolean {
  return view.stores.some((store) => hexDistance(coord, store.coord) <= WAREHOUSE_DELIVERY_RADIUS)
}

/** 已派工人里有没有通勤 >4 游戏小时的：有则工地卡提示在本块建 residence */
function commuteHint(
  site: SelectionView['sites'][number] | undefined,
  coord: TileCoord,
  view: SelectionView,
): boolean {
  if (site === undefined || site.workers.length === 0) return false
  const villagers = view.villagers ?? []
  const roads = view.roads ?? []
  const perEdge = VILLAGER_TILE_GAME_SECONDS / VILLAGER_WORK_WALK_MULTIPLIER
  return site.workers.some((worker) => {
    const villager = villagers.find((each) => each.id === worker.id)
    if (villager === undefined) return false
    const route = routeBetween(villager.home, coord, roads, view.tiles, false)
    if (route.length === 0) return false
    return routeEdges(route, villager.home, coord) * perEdge > COMMUTE_HINT_GAME_SECONDS
  })
}

/** 超 48 格无本地仓提示：工地卡看自己覆不覆盖，仓库卡看有没有漏网的工地 / 住址 */
function localWarehouseHint(
  site: SelectionView['sites'][number] | undefined,
  coord: TileCoord,
  view: SelectionView,
): boolean {
  if (site === undefined || site.stage !== 'finished') return false
  if (site.building === 'warehouse') {
    return view.sites.some(
      (next) =>
        next.stage === 'finished' &&
        needsSupply(next.building) &&
        !coveredByWarehouse(next.coord, view),
    )
  }
  return needsSupply(site.building) && !coveredByWarehouse(coord, view)
}

export function selectionOf(view: SelectionView, coord: TileCoord): TileSelection | null {
  const info = view.tiles.get(coord)
  if (info === undefined || !info.inside) return null
  const site = view.sites.find(
    (next) =>
      sameCoord(next.coord, coord) ||
      (next.annexes?.some((annex) => sameCoord(annex, coord)) ?? false),
  )
  const serial = site === undefined ? null : buildingSerialOf(view.sites, coord)
  const field = view.fields.find((next) => sameCoord(next.coord, coord))
  const store = view.stores.find((next) => sameCoord(next.coord, coord))
  const homeSupply =
    site === undefined || !sameCoord(site.coord, coord)
      ? undefined
      : homeSupplyAt(view.supplies ?? [], site.coord)
  const required = site === undefined ? 0 : jobSlotsOf(site.building)
  // 采集目标挂在伐木场那条工地上，选中的是目标格，不是伐木场本身
  const gatheringSite = view.sites.find(
    (next) =>
      next.harvest?.target !== null &&
      next.harvest?.target !== undefined &&
      sameCoord(next.harvest.target, coord),
  )
  const harvest = gatheringSite?.harvest
  // 暂停 / 没工人的场不算在采，目标格不标 Gathering
  const gathering =
    gatheringSite === undefined ||
    gatheringSite.paused ||
    gatheringSite.workers.length === 0
      ? undefined
      : harvest?.resource
  const resources = tileResourcesOf(view.props, view.fish, coord)
  const planting = view.plantings.find((entry) => sameCoord(entry.coord, coord))
  return {
    coord,
    parcel: info.parcel ?? 1,
    terrain: info.terrain,
    ...(info.element === undefined ? {} : { element: info.element }),
    ...(site === undefined ? {} : { building: site.building }),
    // 商队出现点那格也标建筑一栏：牌子就是那面旗
    ...(view.caravanPost !== null && sameCoord(view.caravanPost, coord)
      ? { building: 'caravan-post' as const }
      : {}),
    ...(serial === null ? {} : { serial }),
    // 商队正驻在这一格（落脚格 + 歇脚 / 过夜两段）：卡片多一行 Caravan
    ...(view.caravan !== null &&
    (view.caravan.stage === 'resting' || view.caravan.stage === 'camped') &&
    sameCoord(view.caravan.target, coord)
      ? { caravan: view.caravan.stage }
      : {}),
    ...(field === undefined
      ? {}
      : {
          field: {
            crop: field.crop,
            stage: field.stage,
            progress: field.progress,
            remaining: field.remaining,
            harvesting: field.harvesting,
          },
        }),
    ...(required === 0 || site === undefined || site.paused
      ? {}
      : { job: { required, assigned: site.workers.length } }),
    // 通勤 >4 游戏小时：提示在本块建 residence（只读不自动建）
    ...(commuteHint(site, coord, view) ? { commuteHint: true } : {}),
    // 超 48 格无本地仓：补料 / 送仓不生效，提示本地建仓（工地卡与仓库卡）
    ...(localWarehouseHint(site, coord, view) ? { localWarehouseHint: true } : {}),
    ...(gathering === undefined ? {} : { gathering }),
    ...(site === undefined || site.stage !== 'finished' || !isPausable(site.building)
      ? {}
      : { pause: { paused: site.paused } }),
    ...(site?.building === 'base-camp' && sameCoord(site.coord, coord)
      ? { upgrade: { block: view.campUpgrade } }
      : site?.building === 'grand-camp' && sameCoord(site.coord, coord)
        ? { upgrade: { block: view.greatCampUpgrade } }
        : site?.lumberUpgrade !== undefined
          ? { upgrade: { block: site.lumberUpgrade } }
          : site?.quarryUpgrade !== undefined
            ? { upgrade: { block: site.quarryUpgrade } }
            : site?.residenceUpgrade !== undefined
              ? { upgrade: { block: site.residenceUpgrade } }
              : {}),
    ...(planting === undefined ? {} : { growth: { progress: planting.progress } }),
    ...(site?.harvest === undefined
      ? {}
      : {
          inventory: {
            resource: site.harvest.resource,
            stored: Math.floor(site.harvest.stored),
            capacity: site.harvest.capacity,
            full: site.harvest.full,
            exhausted: site.harvest.exhausted,
            ...(site.building === 'stone-yard'
              ? {
                  perHour: stonePitPerHour(
                    view.tiles,
                    site.coord,
                    coverageRadiusOf('stone-yard') ?? 0,
                  ),
                }
              : {}),
          },
        }),
    ...(site?.farm === undefined
      ? {}
      : {
          inventory: {
            resource: 'food' as const,
            crop: site.farm.crop,
            cropChoices: site.farm.cropChoices,
            stored: Math.floor(site.farm.stored),
            capacity: site.farm.capacity,
            full: site.farm.full,
          },
        }),
    ...(site?.process === undefined
      ? {}
      : {
          inventory: {
            resource: site.process.product,
            stored: site.process.stored,
            capacity: site.process.capacity,
            full: site.process.full,
            raws: site.process.raws,
          },
        }),
    // 工具加成 AGE III 起展示：AGE I / II 连工具素材都没有，不上卡
    ...(homeSupply === undefined || view.experience.age < 3
      ? {}
      : { supply: supplySummaryOf(homeSupply) }),
    // 享受料 / 心情 AGE IV 起展示：不到纪元整条不带
    ...(homeSupply === undefined || view.experience.age < HOME_LUXURY_AGE
      ? {}
      : {
          luxury: luxurySummaryOf(
            homeSupply,
            view.seconds === undefined ? false : isFrozenSeason(calendarAt(view.seconds).season),
          ),
        }),
    ...(store === undefined
      ? {}
      : {
          storage: {
            total: store.total,
            capacity: store.capacity,
            stock: store.stock,
            kinds: resourceRowsOf(view.experience.age)
              .flat()
              .filter(isStoredResourceKind),
          },
        }),
    // 采到的那部分已经从树 / 石头 / 鱼里扣走：卡片显示目标格还剩多少
    resources:
      harvest === undefined
        ? resources
        : depleteResources(resources, harvest.resource, harvest.remaining),
  }
}
