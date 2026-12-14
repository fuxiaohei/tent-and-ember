/**
 * 里程碑结算：每帧对没达成的逐条判，达成一条送经验 + 记进镇志。
 *
 * 排在调度最后，判定用的读数（建成建筑 / 仓储 / 计数 / 日历）当帧已经结完。
 * 全部达成后直接返回；同一条只达成一次，达成顺序就是镇志的顺序。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { MILESTONE_SPECS } from '@src/game/core/balance'
import { grantExperience } from '@src/game/core/experience'
import { milestoneFactsOf, milestoneMet } from '@src/game/core/milestones'
import { addStock } from '@src/game/core/resources'
import {
  Chronicle,
  Experience,
  Expansion,
  MealPlan,
  Sites,
  Storage,
  Tech,
  Time,
  Villagers,
} from '@src/game/world/schema'

export const settleMilestones = System(
  'Game/SettleMilestones',
  {
    resources: {
      time: readResource(Time),
      sites: readResource(Sites),
      villagers: readResource(Villagers),
      storage: readResource(Storage),
      mealPlan: readResource(MealPlan),
      tech: readResource(Tech),
      expansion: readResource(Expansion),
      chronicle: writeResource(Chronicle),
      experience: writeResource(Experience),
    },
  },
  ({ resources }) => {
    const chronicle = resources.chronicle.get()
    if (chronicle.milestones.length >= MILESTONE_SPECS.length) return
    const sites = resources.sites.get()
    const store = resources.storage.get()
    const facts = milestoneFactsOf({
      seconds: resources.time.get().seconds,
      sites,
      storage: store.warehouses.reduce(
        (total, warehouse) => addStock(total, warehouse.stock),
        store.camp,
      ),
      people: resources.villagers.get().length,
      mealChoices: resources.mealPlan.get().choices,
      deliveries: chronicle.deliveries,
      trades: chronicle.trades,
      festivals: chronicle.festivals,
      incidentAt: chronicle.incidentAt,
      age: resources.experience.get().state.age,
      techOwned: resources.tech.get()?.owned ?? [],
      parcels: resources.expansion.get().parcels,
    })
    const done = new Set(chronicle.milestones.map((entry) => entry.id))
    let next = chronicle
    let runtime = resources.experience.get()
    for (const spec of MILESTONE_SPECS) {
      if (done.has(spec.id) || !milestoneMet(spec, facts)) continue
      runtime = grantExperience(runtime, sites, resources.tech.get(), {
        reason: 'milestone',
        amount: spec.xp,
        goal: spec.id,
      })
      next = { ...next, milestones: [...next.milestones, { id: spec.id, at: facts.seconds }] }
      done.add(spec.id)
    }
    if (runtime !== resources.experience.get()) resources.experience.set(runtime)
    if (next !== chronicle) resources.chronicle.set(next)
  },
)
