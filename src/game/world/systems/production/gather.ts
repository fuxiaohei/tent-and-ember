/**
 * 生产：鱼回补、种植园轮种、伐木 / 采石 / 捕鱼、锯木厂加工、熏鱼坊加工。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { OMEN_AUTUMN_RAIN_GATHER } from '@src/game/core/balance'
import { coverageRadiusOf, stageAt, totalGameSecondsOf } from '@src/game/core/construction'

import { efficiencyOf, machineryRateOf, moodRateOf } from '@src/game/core/efficiency'
import { homeSupplyBonusOf } from '@src/game/core/supplies'
import { calendarAt } from '@src/game/core/gameTime'
import { sameCoord, tileKey } from '@src/game/core/hex/coords'

import {
  GATHER_SPECS,
  gatherResource,
  stonePitGain,
  type GatherWorld,
  type SiteHarvest,
} from '@src/game/core/hex/harvest'

import { isFrozenSeason } from '@src/game/core/season'
import { Fish, Grid, Harvests, Props, Sites, Supplies, Tech, Tiles, Time, Villagers } from '@src/game/world/schema'

import { activeOmenOf } from './omen'

/**
 * 采集：建成的伐木场采林地、采石场采石头、渔场捞湖里的鱼，一格只归一座场子。
 * 木石从最近的一格开始，渔场从鱼最多的水格开始（含自己那一格）。
 *
 * 速率、选格与采完换格都在 `core/hex/harvest.ts`（按建筑查 `GATHER_SPECS`）；
 * 这里只负责把每座场子的状态接上，变了才写格子表、树石、鱼与采集状态。
 */
export const gatherResources = System(
  'Game/GatherResources',
  {
    resources: {
      sites: readResource(Sites),
      harvests: writeResource(Harvests),
      tiles: writeResource(Tiles),
      props: writeResource(Props),
      fish: writeResource(Fish),
      grid: readResource(Grid),
      time: readResource(Time),
      villagers: readResource(Villagers),
      supplies: readResource(Supplies),
      tech: readResource(Tech),
    },
  },
  ({ resources }) => {
    const sites = resources.sites.get()
    const states = resources.harvests.get()
    const now = resources.time.get().seconds
    const omen = activeOmenOf(resources.grid.get().seed, now)
    const supplies = resources.supplies.get()
    const machinery = machineryRateOf(resources.tech.get()?.owned)
    const finished = sites.filter(
      (site) => GATHER_SPECS[site.building] !== undefined && stageAt(site, now) === 'finished',
    )
    /** 还在场上、这一帧不采的状态（升级 / 施工中）：原样留着，场里的存货与进度都不丢 */
    const idle = states.filter(
      (state) =>
        !finished.some((site) => sameCoord(site.coord, state.camp)) &&
        sites.some((site) => sameCoord(site.coord, state.camp)),
    )
    if (finished.length === 0) {
      const idleSame =
        idle.length === states.length && idle.every((state, index) => state === states[index])
      if (!idleSame) resources.harvests.set(idle)
      return
    }
    const originalTiles = resources.tiles.get()
    const originalProps = resources.props.get()
    const originalFish = resources.fish.get()
    const originalWorld: GatherWorld = {
      tiles: originalTiles,
      props: originalProps,
      fish: originalFish,
      frozen: isFrozenSeason(calendarAt(now).season),
    }
    let world = originalWorld
    const next: SiteHarvest[] = [...idle]
    /** 这一帧已经归前面几座场子的目标格：一格只归一座场子采 */
    const claimed = new Set<string>()
    for (const site of finished) {
      const spec = GATHER_SPECS[site.building]
      if (spec === undefined) continue
      // 暂停 / 没工人：保留采集状态不推进，lastAt 由补人时对齐
      if (site.paused || site.workers.length === 0) {
        const state = states.find((entry) => sameCoord(entry.camp, site.coord))
        if (state !== undefined) next.push(state)
        continue
      }
      const prev = states.find((state) => sameCoord(state.camp, site.coord)) ?? {
        camp: site.coord,
        target: null,
        targetAmount: 0,
        taken: 0,
        stored: 0,
        lastAt: now,
      }
      // 施工期间不采：采样起点至少从建成那一刻算，别把工期（如伐木场升级）补成产值
      const finishedAt =
        site.startedAt === null ? 0 : site.startedAt + totalGameSecondsOf(site.building)
      // 秋雨连绵只压木石，渔场照常
      const gatherRate =
        omen === 'autumn-rain' && spec.resource !== 'fish' ? OMEN_AUTUMN_RAIN_GATHER : 1
      const step = gatherResource(
        finishedAt > prev.lastAt ? { ...prev, lastAt: finishedAt } : prev,
        spec,
        world,
        now,
        coverageRadiusOf(site.building) ?? 0,
        claimed,
        efficiencyOf(
          site.building,
          site.workers,
          resources.villagers.get(),
          now,
          (villager) => moodRateOf(villager.mood),
          (villager) => homeSupplyBonusOf(supplies.homes, villager.home),
        ) *
          gatherRate *
          machinery,
      )
      // 采石坑凭空挖石：按覆盖里石头地形的格数进场上存货，不扣地形上的石头
      const pit =
        site.building === 'stone-yard'
          ? stonePitGain(
              originalTiles,
              site.coord,
              coverageRadiusOf(site.building) ?? 0,
              Math.max(prev.lastAt, finishedAt),
              now,
              step.harvest.stored,
              machinery,
            )
          : 0
      next.push(pit > 0 ? { ...step.harvest, stored: step.harvest.stored + pit } : step.harvest)
      if (step.harvest.target !== null) claimed.add(tileKey(step.harvest.target))
      world = step.world
    }
    // 一份都没变就什么都不写：暂停时快照照旧交回同一个对象
    const sameStates =
      next.length === states.length && next.every((state, index) => state === states[index])
    if (sameStates && world === originalWorld) return
    resources.harvests.set(next)
    if (world.tiles !== originalTiles) resources.tiles.set(world.tiles)
    if (world.props !== originalProps) resources.props.set(world.props)
    if (world.fish !== originalFish) resources.fish.set(world.fish)
  },
)
