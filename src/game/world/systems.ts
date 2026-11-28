/**
 * 世界的系统与顺序。
 */
import { System, readResource, schedule, service, writeResource } from '@src/ecs'
import {
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import { buildBlock, jobSlotsOf, stageAt } from '@src/game/core/construction'
import { advanceGameSeconds } from '@src/game/core/gameTime'
import { recoverFish } from '@src/game/core/hex/fish'
import { hexDistance, sameCoord } from '@src/game/core/hex/coords'
import { roadPath, roadTo, withLinks } from '@src/game/core/hex/roads'
import { shortestWalk } from '@src/game/core/hex/reach'
import { idleVillagers, villagersAt, type Villager } from '@src/game/core/villagers'
import { Fish, Grid, HostInput, Roads, Sites, Tiles, Time, Villagers } from '@src/game/world/schema'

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
 * 规则在 `core/construction.ts`（`buildBlock`）：地、树石、占地，伐木场还要求挨着林子。
 * 阶段与进度不存，读模型按动工时刻现算。
 *
 * 顺带铺路：从这一格往外接到最近的一格路或建筑上（第一座建筑没得接，不铺）。
 */
export const placeBuilding = System(
  'Game/PlaceBuilding',
  {
    resources: {
      tiles: readResource(Tiles),
      sites: writeResource(Sites),
      roads: writeResource(Roads),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.place
    if (request === undefined) return
    services.input.place = undefined
    const sites = resources.sites.get()
    if (buildBlock(request.building, request.coord, resources.tiles.get(), sites) !== null) {
      return
    }
    resources.sites.set([
      ...sites,
      {
        building: request.building,
        coord: request.coord,
        // 有岗位的建筑等人到齐才动工，其它建筑落位即开工
        startedAt: jobSlotsOf(request.building) > 0 ? null : resources.time.get().seconds,
        workers: [],
      },
    ])
    // 新建筑自己还没记账：先按已有的路网找最近的一格接上
    const roads = resources.roads.get()
    const network = { roads, sites: sites.map((site) => site.coord) }
    resources.roads.set(withLinks(roads, roadTo(request.coord, network, resources.tiles.get())))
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
 * 人口：营地一建成，就按「地图种子 + 营地格」长出这一批人。
 * 判重看住址（营地格），所以同一座营地只长一次；工作地以后由岗位系统改。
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
    for (const site of resources.sites.get()) {
      if (site.building !== 'base-camp' || stageAt(site, now) !== 'finished') continue
      if (villagers.some((villager) => sameCoord(villager.home, site.coord))) continue
      grown.push(...villagersAt(site.coord, resources.grid.get().seed))
    }
    if (grown.length > 0) resources.villagers.set([...villagers, ...grown])
  },
)

/**
 * 派工：有岗位的工地按空缺从闲人里补人。
 *
 * 到岗时间按路网算：营地 → 沿路 → 工地，每格 `VILLAGER_TILE_GAME_SECONDS`，
 * 上班赶路按 `VILLAGER_WORK_WALK_MULTIPLIER` 加速。
 * 满员那一刻才写 `startedAt`（这一批人里最晚到岗的时刻），所以没满员的工地一直停在地基。
 */
export const assignJobs = System(
  'Game/AssignJobs',
  {
    resources: {
      sites: writeResource(Sites),
      villagers: writeResource(Villagers),
      roads: readResource(Roads),
      tiles: readResource(Tiles),
      time: readResource(Time),
    },
  },
  ({ resources }) => {
    const villagers = resources.villagers.get()
    const sites = resources.sites.get()
    if (villagers.length === 0 || sites.length === 0) return
    const home = villagers[0]?.home
    if (home === undefined) return
    const roads = resources.roads.get()
    const tiles = resources.tiles.get()
    const now = resources.time.get().seconds

    const taken = new Set<number>()
    const assigned: { readonly id: number; readonly site: number; readonly arriveAt: number }[] = []
    for (let index = 0; index < sites.length; index++) {
      const site = sites[index]!
      const slots = jobSlotsOf(site.building)
      if (slots === 0 || site.workers.length >= slots) continue
      const picked = idleVillagers(
        villagers.filter((villager) => !taken.has(villager.id)),
        slots - site.workers.length,
      )
      if (picked.length === 0) continue
      // 工人都是营地邻格上的闲人；路网从营地走到工地，再给「空位 → 营地」那一段算一格
      const route = roadPath(home, site.coord, roads)
      const walk = route.length > 0 ? route : shortestWalk(home, [site.coord], tiles)
      const edges = walk.length > 1 ? walk.length - 1 : hexDistance(home, site.coord)
      const arriveAt =
        now + ((edges + 1) * VILLAGER_TILE_GAME_SECONDS) / VILLAGER_WORK_WALK_MULTIPLIER
      for (const villager of picked) {
        taken.add(villager.id)
        assigned.push({ id: villager.id, site: index, arriveAt })
      }
    }
    if (assigned.length === 0) return

    const workplace = new Map(assigned.map((entry) => [entry.id, sites[entry.site]!.coord]))
    const nextVillagers = villagers.map((villager) => {
      const coord = workplace.get(villager.id)
      return coord === undefined ? villager : { ...villager, workplace: coord }
    })
    const nextSites = sites.map((site, index) => {
      const crew = assigned.filter((entry) => entry.site === index)
      if (crew.length === 0) return site
      const workers = [...site.workers, ...crew.map(({ id, arriveAt }) => ({ id, arriveAt }))]
      const full = workers.length >= jobSlotsOf(site.building)
      return {
        ...site,
        workers,
        startedAt: full ? Math.max(...workers.map((worker) => worker.arriveAt)) : site.startedAt,
      }
    })
    resources.villagers.set(nextVillagers)
    resources.sites.set(nextSites)
  },
)

export const gameSchedule = schedule(
  advanceTime,
  fishRecovery,
  placeBuilding,
  growPopulation,
  assignJobs,
)
