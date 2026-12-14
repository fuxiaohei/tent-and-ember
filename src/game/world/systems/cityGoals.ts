/**
 * 建城收尾结算：条件全满足的那一拍记下 `cityCompletedAt`，只记一次。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { stageAt } from '@src/game/core/construction'
import { cityGoalMet } from '@src/game/core/cityGoals'
import { experienceCapOf, experienceUnlocksOf } from '@src/game/core/experience'
import {
  Chronicle,
  Experience,
  Expansion,
  Sites,
  Tech,
  Time,
  Villagers,
} from '@src/game/world/schema'

export const settleCityGoals = System(
  'Game/SettleCityGoals',
  {
    resources: {
      time: readResource(Time),
      sites: readResource(Sites),
      tech: readResource(Tech),
      expansion: readResource(Expansion),
      villagers: readResource(Villagers),
      experience: readResource(Experience),
      chronicle: writeResource(Chronicle),
    },
  },
  ({ resources }) => {
    const chronicle = resources.chronicle.get()
    if (chronicle.foundedAt === null || (chronicle.cityCompletedAt ?? null) !== null) return
    const now = resources.time.get().seconds
    const sites = resources.sites.get()
    const tech = resources.tech.get()
    const state = resources.experience.get().state
    const cap = experienceCapOf(state.age, experienceUnlocksOf(state.age, sites, tech))
    const stoneResidences = sites.filter(
      (site) => site.building === 'stone-residence' && stageAt(site, now) === 'finished',
    ).length
    const met = cityGoalMet({
      value: state.value,
      cap,
      people: resources.villagers.get().length,
      techOwned: tech?.owned ?? [],
      parcels: resources.expansion.get().parcels,
      stoneResidences,
    })
    if (!met) return
    resources.chronicle.set({ ...chronicle, cityCompletedAt: now })
  },
)
