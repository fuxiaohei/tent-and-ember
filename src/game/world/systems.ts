/**
 * 世界的系统与顺序。
 */
import { System, readResource, schedule, service, writeResource } from '@src/ecs'
import { buildBlock, stageAt } from '@src/game/core/construction'
import { advanceGameSeconds } from '@src/game/core/gameTime'
import { recoverFish } from '@src/game/core/hex/fish'
import { roadTo, withLinks } from '@src/game/core/hex/roads'
import { sameCoord } from '@src/game/core/hex/coords'
import { villagersAt, type Villager } from '@src/game/core/villagers'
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
      { building: request.building, coord: request.coord, startedAt: resources.time.get().seconds },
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

export const gameSchedule = schedule(advanceTime, fishRecovery, placeBuilding, growPopulation)
