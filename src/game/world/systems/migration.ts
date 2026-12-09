/**
 * 离乡：挂进想走档满 `VILLAGER_DEPARTURE_GAME_SECONDS` 的人，在之后的第一个 08:00 走人。
 * 每天至多走一个 —— 挂得最久的先走（平手 id 小），到点没轮到的计时起点顺延一天，
 * 拍点退到明天 08:00。住营地 / 大营的不走、也不挡队列。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { DAY_GAME_SECONDS, VILLAGER_DEPARTURE_GAME_SECONDS } from '@src/game/core/balance'
import { sameCoord } from '@src/game/core/hex/coords'
import { Chronicle, Sites, Time, Villagers } from '@src/game/world/schema'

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
            ? { ...villager, leavingSince: (villager.leavingSince ?? 0) + DAY_GAME_SECONDS }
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
