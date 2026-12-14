/**
 * 时间推进、落建筑、暂停与营地升级：都是在输入那一 tick 就地结算的系统。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import {
  EXPERIENCE_CAMP_GAIN,
  EXPERIENCE_UNLOCK_GAIN,
  ROAD_SHORTCUT_MAX_LENGTH,
  ROAD_SHORTCUT_SPUR_RATIO,
} from '@src/game/core/balance'

import { grantExperience } from '@src/game/core/experience'
import { buildCostOf, isBuildingLocked, jobSlotsOf, placeBlock } from '@src/game/core/construction'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { caravanPostOf } from '@src/game/core/hex/caravanPost'

import { roadTo, shortcutOf, withLinks } from '@src/game/core/hex/roads'
import { addStock, spendResources } from '@src/game/core/resources'

import {
  CaravanPost,
  Experience,
  Grid,
  HostInput,
  Plantations,
  Roads,
  Sites,
  Storage,
  Tech,
  Tiles,
  Time,
} from '@src/game/world/schema'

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
      tech: readResource(Tech),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.place
    if (request === undefined) return
    services.input.place = undefined
    // 科技没解锁的建筑当没点
    if (isBuildingLocked(request.building, resources.tech.get()?.owned ?? [])) return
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
        resources.caravanPost.get()?.coord ?? null,
        resources.roads.get(),
        resources.time.get().seconds,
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
    // 市场落下的同趟定商队出现点：地图边缘挑走得到市场的一格，挑定写档不再挪；顺手记下落成时刻（判补场）
    if (request.building === 'market') {
      const placed = resources.sites.get()
      const spot = caravanPostOf(
        resources.grid.get().cells,
        resources.tiles.get(),
        placed,
        request.coord,
        fields,
      )
      resources.caravanPost.set(
        spot === null ? null : { coord: spot, placedAt: resources.time.get().seconds },
      )
    }
    // 放下营地 / 市场送经验，变动排进队列给 toast 报；市场同时是 AGE II 的解锁项，落位之后才算上限
    const camp = request.building === 'base-camp'
    if (camp || request.building === 'market') {
      resources.experience.set(
        grantExperience(resources.experience.get(), resources.sites.get(), resources.tech.get(), {
          reason: camp ? 'camp' : 'market',
          amount: camp ? EXPERIENCE_CAMP_GAIN : EXPERIENCE_UNLOCK_GAIN,
        }),
      )
    }
    // 新建筑自己还没记账：先按已有的路网找最近的一格接上（渔场铺到岸边）
    const roads = resources.roads.get()
    const tiles = resources.tiles.get()
    const access = accessTileOf(request.coord, request.building, tiles)
    const network = { roads, sites: sites.map((site) => site.coord) }
    const connection = roadTo(access, network, tiles)
    let laid = withLinks(roads, connection)
    // 顺带踩近道：跟每座已有建筑比一条，绕得太远的拉一段直走进图。
    // 但近道不比接驳段铺得远：不超过它的 2 倍、也不超过 10 段
    const maxShortcut = Math.min(
      ROAD_SHORTCUT_MAX_LENGTH,
      Math.max(connection.length - 1, 0) * ROAD_SHORTCUT_SPUR_RATIO,
    )
    for (const site of sites) {
      const path = shortcutOf(
        access,
        accessTileOf(site.coord, site.building, tiles),
        laid,
        tiles,
        maxShortcut,
      )
      if (path.length > 1) laid = withLinks(laid, path)
    }
    // 市场这一趟再从商队出现点铺一条直通市场的路：商队进岛跑的就是这条道
    const post = resources.caravanPost.get()
    resources.roads.set(
      request.building === 'market' && post !== null
        ? withLinks(laid, roadTo(post.coord, { roads: [], sites: [request.coord] }, tiles))
        : laid,
    )
  },
)
