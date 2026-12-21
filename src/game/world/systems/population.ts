/**
 * 人口与派工：住址建成后长人，再按岗位空缺把人分到工地。
 */
import { System, readResource, writeResource } from '@src/ecs'
import {
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import { housingOf, jobSlotsOf, stageAt } from '@src/game/core/construction'
import { accessTileOf } from '@src/game/core/hex/coverage'
import { sameCoord } from '@src/game/core/hex/coords'
import {
  routeBetween,
  routeEdges,
  routeTravelSeconds,
  stoneRoadsOf,
} from '@src/game/core/hex/roads'
import {
  idleVillagers,
  jobPickScore,
  nextVillagerId,
  traitMatches,
  traitOf,
  villagersAt,
  type Villager,
} from '@src/game/core/villagers'
import {
  Carts,
  Grid,
  Harvests,
  Roads,
  Sites,
  Tech,
  Tiles,
  Time,
  Villagers,
} from '@src/game/world/schema'


/**
 * 人口：住处落成那一拍，按「地图种子 + 住址格」长出这一批人。
 * 只在刚落成那拍长一次 —— 被离乡走空的住处不补满，补人归迁入节拍（0.3.7-3）。
 * 营地升大营那拍已经在原址加过人（住址有人就跳过）；工作地以后由岗位系统改。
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
    const lastAt = resources.time.get().lastAt
    const grown: Villager[] = []
    // id 顺延不撞号：从现存最大 id 起（离乡后长度会缩水，拿长度起会撞）
    let nextId = nextVillagerId(villagers)
    for (const site of resources.sites.get()) {
      const housing = housingOf(site.building)
      if (housing === 0 || stageAt(site, now) !== 'finished') continue
      if (stageAt(site, lastAt) === 'finished') continue
      if (villagers.some((villager) => sameCoord(villager.home, site.coord))) continue
      grown.push(...villagersAt(site.coord, resources.grid.get().seed, nextId, housing))
      nextId += housing
    }
    if (grown.length > 0) resources.villagers.set([...villagers, ...grown])
  },
)

/**
 * 派工：先让暂停的场放人，再给有岗位的工地按空缺补人。挑人按距离 60% + 特质 40% 加权。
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
      tech: readResource(Tech),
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
    const stoneRoads = stoneRoadsOf(resources.tech.get()?.owned)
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
      // 通勤距离先量好：挑人按「距离 60% + 特质 40%」加权，到岗时刻也用这一份；
      // 终点量到工位格（渲染实际走的终点），量到格心会多估一格、人到了还不开工
      const stand = accessTileOf(site.coord, site.building, tiles)
      const pool = nextVillagers.filter((villager) => !taken.has(villager.id))
      const edgesOf = new Map<number, number>()
      const travelOf = new Map<number, number>()
      for (const villager of pool) {
        const route = routeBetween(villager.home, stand, roads, tiles, false)
        edgesOf.set(villager.id, routeEdges(route, villager.home, stand))
        travelOf.set(
          villager.id,
          routeTravelSeconds(
            route,
            villager.home,
            stand,
            roads,
            VILLAGER_TILE_GAME_SECONDS / VILLAGER_WORK_WALK_MULTIPLIER,
            stoneRoads,
          ),
        )
      }
      const farthest = Math.max(1, ...edgesOf.values())
      const picked = idleVillagers(pool, slots - site.workers.length, (villager) =>
        jobPickScore(
          edgesOf.get(villager.id)!,
          farthest,
          traitMatches(traitOf(villager.seed), site.building),
          tiles.get(villager.home)?.parcel === tiles.get(site.coord)?.parcel,
        ),
      )
      if (picked.length === 0) continue
      for (const villager of picked) {
        const arriveAt = now + travelOf.get(villager.id)!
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
