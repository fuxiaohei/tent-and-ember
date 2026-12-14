/**
 * 离乡：挂进想走档满 `VILLAGER_DEPARTURE_GAME_SECONDS` 的人，在之后的第一个 08:00 走人。
 * 每天至多走一个 —— 挂得最久的先走（平手 id 小），到点没轮到的计时起点顺延一天，
 * 拍点退到明天 08:00。住营地 / 大营的不走、也不挡队列。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import {
  DAY_GAME_SECONDS,
  GUEST_WAIT_GAME_SECONDS,
  MOOD_BASE,
  VILLAGER_DEPARTURE_GAME_SECONDS,
  VILLAGER_TILE_GAME_SECONDS,
  VILLAGER_WORK_WALK_MULTIPLIER,
} from '@src/game/core/balance'
import { housingOf, isCampBuilding, stageAt, type BuildSite } from '@src/game/core/construction'
import { calendarAt, gameSecondsOf } from '@src/game/core/gameTime'
import { sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { routeBetween, routeTravelSeconds, stoneRoadsOf } from '@src/game/core/hex/roads'
import { mixSeed } from '@src/game/core/random'
import { arrivalCountOf, guestOf, nextVillagerId, type Villager } from '@src/game/core/villagers'
import {
  Arrivals,
  CaravanPost,
  Chronicle,
  Grid,
  HostInput,
  Roads,
  Sites,
  Tech,
  Tiles,
  Time,
  Villagers,
} from '@src/game/world/schema'

/** 走人的钟点 */
const DEPARTURE_HOUR = 8

/** 从 `at` 起第一个 08:00（正点撞上算它）：离乡拍点 */
function departureGateAt(at: number): number {
  const dayStart = Math.floor(at / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
  const gate = dayStart + DEPARTURE_HOUR * 3600
  return gate >= at ? gate : gate + DAY_GAME_SECONDS
}

export const departVillagers = System(
  'Game/DepartVillagers',
  {
    resources: {
      villagers: writeResource(Villagers),
      sites: writeResource(Sites),
      chronicle: writeResource(Chronicle),
      time: readResource(Time),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    // 只走居住营地的：住营地 / 大营的不走、也不挡队列
    const candidates = resources.villagers.get().flatMap((villager) => {
      const since = villager.leavingSince
      if (since == null) return []
      const home = sites.find((site) => sameCoord(site.coord, villager.home))
      return home?.building === 'residence' ? [{ villager, since }] : []
    })
    if (candidates.length === 0) return
    // 挂得最久的先走（平手 id 小）：他走了轮到下一个，同日到点也一天一个
    const first = candidates.reduce((oldest, each) =>
      each.since < oldest.since ||
      (each.since === oldest.since && each.villager.id < oldest.villager.id)
        ? each
        : oldest,
    )
    if (now < departureGateAt(first.since + VILLAGER_DEPARTURE_GAME_SECONDS)) return
    /** 到点没轮到的：计时起点顺延一天，拍点退到明天 08:00 */
    const delayed = new Set(
      candidates
        .filter(
          (each) =>
            each !== first && departureGateAt(each.since + VILLAGER_DEPARTURE_GAME_SECONDS) <= now,
        )
        .map((each) => each.villager.id),
    )
    resources.villagers.set(
      resources.villagers
        .get()
        .filter((villager) => villager.id !== first.villager.id)
        .map((villager) =>
          delayed.has(villager.id)
            ? { ...villager, leavingSince: villager.leavingSince! + DAY_GAME_SECONDS }
            : villager,
        ),
    )
    // 岗位上的名字一并摘掉：空岗交给 `Game/AssignJobs` 下拍补
    resources.sites.set(
      sites.map((site) =>
        site.workers.some((worker) => worker.id === first.villager.id)
          ? { ...site, workers: site.workers.filter((worker) => worker.id !== first.villager.id) }
          : site,
      ),
    )
    const chronicle = resources.chronicle.get()
    resources.chronicle.set({
      ...chronicle,
      departures: chronicle.departures + 1,
      events: [...chronicle.events, { type: 'departure', at: now, name: first.villager.name }],
    })
  },
)

/** 春 D2 / 秋 D4 的 08:00：外来人口的两个波次时刻 */
function arrivalWavesOf(year: number): readonly number[] {
  return [gameSecondsOf(year, 'spring', 2, 8), gameSecondsOf(year, 'autumn', 4, 8)]
}

/** 各住处的空位：只数建完的住处（`capacity − 现住`） */
function vacancyRowsOf(
  sites: readonly BuildSite[],
  villagers: readonly { readonly home: TileCoord }[],
  now: number,
): readonly { readonly coord: TileCoord; readonly left: number }[] {
  return sites.flatMap((site) => {
    const capacity = housingOf(site.building)
    if (capacity === 0 || stageAt(site, now) !== 'finished') return []
    const residents = villagers.filter((villager) => sameCoord(villager.home, site.coord)).length
    return residents >= capacity ? [] : [{ coord: site.coord, left: capacity - residents }]
  })
}

/**
 * 迁入：春 D2 / 秋 D4 的 08:00，商队旗标在档、有空位就来一波人 ——
 * 从入口点沿路走到中心，人数按缺人摇（`arrivalCountOf`，封顶空位），到场等答复。
 */
export const arriveVillagers = System(
  'Game/ArriveVillagers',
  {
    resources: {
      time: readResource(Time),
      sites: readResource(Sites),
      villagers: readResource(Villagers),
      roads: readResource(Roads),
      tiles: readResource(Tiles),
      grid: readResource(Grid),
      post: readResource(CaravanPost),
      tech: readResource(Tech),
      arrivals: writeResource(Arrivals),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const lastAt = resources.time.get().lastAt
    if (resources.arrivals.get() !== null) return
    const post = resources.post.get()
    if (post === null) return
    const sites = resources.sites.get()
    const camp = sites.find((site) => isCampBuilding(site.building))
    if (camp === undefined) return
    const villagers = resources.villagers.get()
    const free = vacancyRowsOf(sites, villagers, now).reduce((sum, row) => sum + row.left, 0)
    if (free <= 0) return
    // 这一拍跨过波次时刻才出人；跨了两个也只走一波（取早的那个）
    let wave: number | null = null
    let waveIndex = 0
    for (let year = calendarAt(lastAt).year; year <= calendarAt(now).year; year++) {
      for (const [index, at] of arrivalWavesOf(year).entries()) {
        if (wave === null && at > lastAt && at <= now) {
          wave = at
          waveIndex = index
        }
      }
    }
    if (wave === null) return
    const seed = resources.grid.get().seed
    const count = Math.min(arrivalCountOf(free, mixSeed(seed, calendarAt(wave).year, waveIndex)), free)
    if (count <= 0) return
    const roads = resources.roads.get()
    const route = routeBetween(post.coord, camp.coord, roads, resources.tiles.get())
    const stoneRoads = stoneRoadsOf(resources.tech.get()?.owned)
    const walk =
      routeTravelSeconds(
        route,
        post.coord,
        camp.coord,
        roads,
        VILLAGER_TILE_GAME_SECONDS / VILLAGER_WORK_WALK_MULTIPLIER,
        stoneRoads,
      ) +
      VILLAGER_TILE_GAME_SECONDS / VILLAGER_WORK_WALK_MULTIPLIER
    const nextId = nextVillagerId(villagers)
    resources.arrivals.set({
      departAt: wave,
      arriveAt: wave + walk,
      route,
      people: guestOf(post.coord, seed, nextId, count),
    })
  },
)

/**
 * 答复门外的客人：都收下（按「空位多的先」填进住处）或者都请回；
 * 到场起 `GUEST_WAIT_GAME_SECONDS` 没答复就当请回。路上（还没到场）不接答复。
 */
export const settleGuests = System(
  'Game/SettleGuests',
  {
    resources: {
      time: readResource(Time),
      sites: readResource(Sites),
      villagers: writeResource(Villagers),
      arrivals: writeResource(Arrivals),
      chronicle: writeResource(Chronicle),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const decision = services.input.guests
    services.input.guests = undefined
    const arrivals = resources.arrivals.get()
    if (arrivals === null) return
    const now = resources.time.get().seconds
    // 答复优先：到点的答复永远有效；路上的点当没点
    if (decision !== undefined && now >= arrivals.arriveAt) {
      resources.arrivals.set(null)
      if (decision === 'reject') return
      // 都收下：空位多的住处先填（同分按 `(col, row)`），id 从现存最大 +1 起
      const villagers = resources.villagers.get()
      const homes = [...vacancyRowsOf(resources.sites.get(), villagers, now)].sort(
        (a, b) => b.left - a.left || a.coord.col - b.coord.col || a.coord.row - b.coord.row,
      )
      let nextId = nextVillagerId(villagers)
      const grown: Villager[] = []
      let person = 0
      for (const home of homes) {
        for (let filled = 0; filled < home.left && person < arrivals.people.length; filled++) {
          const guest = arrivals.people[person]!
          person += 1
          grown.push({
            id: nextId++,
            name: guest.name,
            seed: guest.seed,
            home: home.coord,
            workplace: null,
            mood: MOOD_BASE,
          })
        }
        if (person >= arrivals.people.length) break
      }
      resources.villagers.set([...villagers, ...grown])
      const chronicle = resources.chronicle.get()
      resources.chronicle.set({
        ...chronicle,
        events: [
          ...chronicle.events,
          ...arrivals.people.map((person) => ({ type: 'arrival' as const, at: now, name: person.name })),
        ],
      })
      return
    }
    // 没答复等到超时：按请回走人
    if (now >= arrivals.arriveAt + GUEST_WAIT_GAME_SECONDS) {
      resources.arrivals.set(null)
    }
  },
)
