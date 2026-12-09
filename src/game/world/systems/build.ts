/**
 * 时间推进、落建筑、暂停与营地升级：都是在输入那一 tick 就地结算的系统。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import { CAMP_UPGRADE_POP, EXPERIENCE_CAMP_GAIN, EXPERIENCE_UNLOCK_GAIN } from '@src/game/core/balance'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { grantExperience, upgradeExperience } from '@src/game/core/experience'
import {
  annexCandidates,
  buildCostOf,
  campUpgradeBlock,
  campUpgradeCost,
  greatCampAnnexCandidates,
  greatCampUpgradeBlock,
  greatCampUpgradeCost,
  isPausable,
  jobSlotsOf,
  lumberAnnexCandidates,
  lumberUpgradeBlock,
  placeBlock,
  stageAt,
} from '@src/game/core/construction'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { caravanPostOf } from '@src/game/core/hex/caravanPost'
import { withoutRocks, withoutTrees } from '@src/game/core/hex/props'
import { isForestElement } from '@src/game/core/hex/tiles'
import { advanceGameSeconds } from '@src/game/core/gameTime'
import { sameCoord } from '@src/game/core/hex/coords'
import { roadTo, withLinks } from '@src/game/core/hex/roads'
import { addStock, spendResources } from '@src/game/core/resources'
import { nextVillagerId, villagersAt } from '@src/game/core/villagers'
import {
  CaravanPost,
  Chronicle,
  Experience,
  Grid,
  HostInput,
  Plantations,
  Props,
  Roads,
  Sites,
  Storage,
  Tech,
  Tiles,
  Time,
  Villagers,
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
      resources.time.set({ seconds, speed, lastAt: time.seconds })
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
      tech: readResource(Tech),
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
        resources.caravanPost.get()?.coord ?? null,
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
    const laid = withLinks(roads, roadTo(access, network, tiles))
    // 市场这一趟再从商队出现点铺一条直通市场的路：商队进岛跑的就是这条道
    const post = resources.caravanPost.get()
    resources.roads.set(
      request.building === 'market' && post !== null
        ? withLinks(laid, roadTo(post.coord, { roads: [], sites: [request.coord] }, tiles))
        : laid,
    )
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
const TIMBER_UPGRADE_SEED_SALT = 6263
const GREAT_CAMP_UPGRADE_SEED_SALT = 6301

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
      caravanPost: readResource(CaravanPost),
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
    const post = resources.caravanPost.get()?.coord ?? null
    if (campUpgradeBlock(tiles, sites, fields, stock, experience.state.value, now, post) !== null) {
      return
    }
    const candidates = annexCandidates(camp.coord, tiles, sites, fields, post)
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
        at === campIndex ? { ...site, building: 'grand-camp', annexes: [pick], startedAt: now } : site,
      ),
    )
    const villagers = resources.villagers.get()
    resources.villagers.set([
      ...villagers,
      ...villagersAt(camp.coord, resources.grid.get().seed, nextVillagerId(villagers), CAMP_UPGRADE_POP),
    ])
  },
)

/**
 * 大营建镇成 3 格大帐：复核条件 → 保住已有的第一附格、摇第三格落哪边 → 扣费 →
 * 经验清零进 AGE III、记 `foundedAt`、主格换 great-camp、进 3 格工地、+4 闲人。
 */
export const upgradeGreatCamp = System(
  'Game/UpgradeGreatCamp',
  {
    resources: {
      sites: writeResource(Sites),
      storage: writeResource(Storage),
      experience: writeResource(Experience),
      chronicle: writeResource(Chronicle),
      villagers: writeResource(Villagers),
      plantations: readResource(Plantations),
      caravanPost: readResource(CaravanPost),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    if (services.input.upgradeGreatCamp !== true) return
    services.input.upgradeGreatCamp = undefined
    const sites = resources.sites.get()
    const campIndex = sites.findIndex((site) => site.building === 'grand-camp')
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
    const post = resources.caravanPost.get()?.coord ?? null
    if (
      greatCampUpgradeBlock(tiles, sites, fields, stock, experience.state.value, now, post) !== null
    ) {
      return
    }
    const existing = camp.annexes?.[0]
    if (existing === undefined) return
    const candidates = greatCampAnnexCandidates(camp.coord, existing, tiles, sites, fields, post)
    const roll = mulberry32(
      mixSeed(resources.grid.get().seed, Math.floor(now), GREAT_CAMP_UPGRADE_SEED_SALT),
    )()
    const pick = candidates[Math.floor(roll * candidates.length)]!
    const paid = spendResources(
      [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)],
      greatCampUpgradeCost(),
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
    const chronicle = resources.chronicle.get()
    resources.chronicle.set({ ...chronicle, foundedAt: now })
    resources.sites.set(
      sites.map((site, at) =>
        at === campIndex
          ? { ...site, building: 'great-camp', annexes: pick, startedAt: now }
          : site,
      ),
    )
    const villagers = resources.villagers.get()
    resources.villagers.set([
      ...villagers,
      ...villagersAt(camp.coord, resources.grid.get().seed, nextVillagerId(villagers), CAMP_UPGRADE_POP),
    ])
  },
)

/**
 * 伐木场升级成 timber camp：科技解锁、建成了、边上还有空位才动 ——
 * 随机挑一个附属格，主格工地换 timber camp、记下附属格、立即重走两段施工；
 * 岗位与暂停状态照旧，产出等建完再恢复。
 */
export const upgradeLumberCamp = System(
  'Game/UpgradeLumberCamp',
  {
    resources: {
      sites: writeResource(Sites),
      tech: readResource(Tech),
      plantations: readResource(Plantations),
      caravanPost: readResource(CaravanPost),
      tiles: writeResource(Tiles),
      props: writeResource(Props),
      grid: readResource(Grid),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const coord = services.input.upgradeLumberCamp
    services.input.upgradeLumberCamp = undefined
    if (coord === undefined) return
    const tech = resources.tech.get()
    if (tech === null || !tech.owned.includes('tree-planting')) return
    const sites = resources.sites.get()
    const index = sites.findIndex(
      (site) => site.building === 'lumber-camp' && sameCoord(site.coord, coord),
    )
    if (index < 0) return
    const site = sites[index]!
    const tiles = resources.tiles.get()
    const fields = resources.plantations.get().flatMap((farm) => farm.order)
    const post = resources.caravanPost.get()?.coord ?? null
    const now = resources.time.get().seconds
    if (lumberUpgradeBlock(site, tiles, sites, fields, post, now) !== null) return
    // 附属格优先挑不带树石的：林子格留着以后还能砍
    const candidates = lumberAnnexCandidates(site.coord, tiles, sites, fields, post)
    const plain = candidates.filter((coord) => tiles.get(coord)?.element === undefined)
    const pool = plain.length > 0 ? plain : candidates
    const roll = mulberry32(
      mixSeed(resources.grid.get().seed, Math.floor(now), TIMBER_UPGRADE_SEED_SALT),
    )()
    const pick = pool[Math.floor(roll * pool.length)]!
    // 选中的林子 / 石头格：树石清掉，别穿过院子
    const element = tiles.get(pick)?.element
    if (element !== undefined) {
      resources.tiles.set(tiles.withoutElement(pick))
      const props = resources.props.get()
      resources.props.set(
        isForestElement(element) ? withoutTrees(props, pick) : withoutRocks(props, pick),
      )
    }
    resources.sites.set(
      sites.map((entry, at) =>
        at === index ? { ...entry, building: 'timber-camp', annexes: [pick], startedAt: now } : entry,
      ),
    )
  },
)
