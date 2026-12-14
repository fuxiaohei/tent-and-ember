/**
 * 时间推进、落建筑、暂停与营地升级：都是在输入那一 tick 就地结算的系统。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import { CAMP_UPGRADE_POP } from '@src/game/core/balance'
import { mixSeed, mulberry32 } from '@src/game/core/random'
import { upgradeExperience } from '@src/game/core/experience'
import {
  annexCandidates,
  campUpgradeBlock,
  campUpgradeCost,
  greatCampAnnexCandidates,
  greatCampUpgradeBlock,
  greatCampUpgradeCost,
  lumberAnnexCandidates,
  lumberUpgradeBlock,
  quarryAnnexCandidates,
  quarryUpgradeBlock,
  residenceUpgradeBlock,
  residenceUpgradeCost,
} from '@src/game/core/construction'

import { withoutRocks, withoutTrees } from '@src/game/core/hex/props'
import { isForestElement } from '@src/game/core/hex/tiles'

import { sameCoord } from '@src/game/core/hex/coords'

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
  Sites,
  Storage,
  Tech,
  Tiles,
  Time,
  Villagers,
} from '@src/game/world/schema'

/** 选附属格的随机盐：和吃饭 / 发车分开，换一档不会撞域 */
const CAMP_UPGRADE_SEED_SALT = 6199
const TIMBER_UPGRADE_SEED_SALT = 6263
const GREAT_CAMP_UPGRADE_SEED_SALT = 6301
const QUARRY_UPGRADE_SEED_SALT = 6421
const RESIDENCE_UPGRADE_SEED_SALT = 6481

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
        at === campIndex
          ? { ...site, building: 'grand-camp', annexes: [pick], startedAt: now }
          : site,
      ),
    )
    const villagers = resources.villagers.get()
    resources.villagers.set([
      ...villagers,
      ...villagersAt(
        camp.coord,
        resources.grid.get().seed,
        nextVillagerId(villagers),
        CAMP_UPGRADE_POP,
      ),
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
      ...villagersAt(
        camp.coord,
        resources.grid.get().seed,
        nextVillagerId(villagers),
        CAMP_UPGRADE_POP,
      ),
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
        at === index
          ? { ...entry, building: 'timber-camp', annexes: [pick], startedAt: now }
          : entry,
      ),
    )
  },
)

/**
 * 采石场升级成石料场：科技解锁、建成了、边上有一格采完石头的空格才动 ——
 * 随机挑一格，主格工地换石料场、记下附属格、立即重走两段施工；
 * 岗位与暂停状态照旧，产出等建完再恢复。附属格是采空的石窝，没有树石要清。
 */
export const upgradeQuarry = System(
  'Game/UpgradeQuarry',
  {
    resources: {
      sites: writeResource(Sites),
      tech: readResource(Tech),
      plantations: readResource(Plantations),
      caravanPost: readResource(CaravanPost),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const coord = services.input.upgradeQuarry
    services.input.upgradeQuarry = undefined
    if (coord === undefined) return
    const tech = resources.tech.get()
    if (tech === null || !tech.owned.includes('dig-stone')) return
    const sites = resources.sites.get()
    const index = sites.findIndex(
      (site) => site.building === 'quarry' && sameCoord(site.coord, coord),
    )
    if (index < 0) return
    const site = sites[index]!
    const tiles = resources.tiles.get()
    const fields = resources.plantations.get().flatMap((farm) => farm.order)
    const post = resources.caravanPost.get()?.coord ?? null
    const now = resources.time.get().seconds
    if (quarryUpgradeBlock(site, tiles, sites, fields, post, now) !== null) return
    const candidates = quarryAnnexCandidates(site.coord, tiles, sites, fields, post)
    const roll = mulberry32(
      mixSeed(resources.grid.get().seed, Math.floor(now), QUARRY_UPGRADE_SEED_SALT),
    )()
    const pick = candidates[Math.floor(roll * candidates.length)]!
    resources.sites.set(
      sites.map((entry, at) =>
        at === index ? { ...entry, building: 'stone-yard', annexes: [pick], startedAt: now } : entry,
      ),
    )
  },
)

/**
 * 住宅升级成石造住宅：科技解锁、建成了、付得起、边上还有空位才动 ——
 * 随机挑一个附属格（营地同款候选），主格工地换石造住宅、记下附属格、立即重走两段施工；
 * 岗位与暂停状态照旧，产出等建完再恢复。
 */
export const upgradeResidence = System(
  'Game/UpgradeResidence',
  {
    resources: {
      sites: writeResource(Sites),
      storage: writeResource(Storage),
      tech: readResource(Tech),
      plantations: readResource(Plantations),
      caravanPost: readResource(CaravanPost),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const coord = services.input.upgradeResidence
    services.input.upgradeResidence = undefined
    if (coord === undefined) return
    const tech = resources.tech.get()
    if (tech === null || !tech.owned.includes('stone-residence')) return
    const sites = resources.sites.get()
    const index = sites.findIndex(
      (site) => site.building === 'residence' && sameCoord(site.coord, coord),
    )
    if (index < 0) return
    const site = sites[index]!
    const tiles = resources.tiles.get()
    const fields = resources.plantations.get().flatMap((farm) => farm.order)
    const store = resources.storage.get()
    const stock = store.warehouses.reduce(
      (total, warehouse) => addStock(total, warehouse.stock),
      store.camp,
    )
    const now = resources.time.get().seconds
    const post = resources.caravanPost.get()?.coord ?? null
    if (residenceUpgradeBlock(site, tiles, sites, fields, stock, post, now) !== null) return
    const candidates = annexCandidates(site.coord, tiles, sites, fields, post)
    const roll = mulberry32(
      mixSeed(resources.grid.get().seed, Math.floor(now), RESIDENCE_UPGRADE_SEED_SALT),
    )()
    const pick = candidates[Math.floor(roll * candidates.length)]!
    const paid = spendResources(
      [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)],
      residenceUpgradeCost(),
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
    resources.sites.set(
      sites.map((entry, at) =>
        at === index
          ? { ...entry, building: 'stone-residence', annexes: [pick], startedAt: now }
          : entry,
      ),
    )
  },
)
