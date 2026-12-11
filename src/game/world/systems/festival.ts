/**
 * 节庆：一年一场（夏 / 秋的 D4）。D3 24:00 前在 Town 面板确认，确认即扣账、单向不退；
 * 到截止没确认就当不办（AGE II 起罚心情、AGE I 只留痕），确认过的 D4 18:00 开席。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import {
  FESTIVAL_MOOD,
  FESTIVAL_MOOD_MISSED,
  FESTIVAL_XP,
} from '@src/game/core/balance'
import { festivalCostOf } from '@src/game/core/festival'
import { grantExperience } from '@src/game/core/experience'
import { calendarAt, festivalAt, festivalDeadlineAt, nextFestivalAt } from '@src/game/core/gameTime'
import { spendResources, type ResourceCost } from '@src/game/core/resources'
import {
  Chronicle,
  Experience,
  Festival,
  Grid,
  HostInput,
  Sites,
  Storage,
  Tech,
  Time,
  Villagers,
} from '@src/game/world/schema'

/** Town 面板的「确认」：条件不满足就当没点 */
export const confirmFestival = System(
  'Game/ConfirmFestival',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      experience: readResource(Experience),
      villagers: readResource(Villagers),
      storage: writeResource(Storage),
      festival: writeResource(Festival),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.confirmFestival
    services.input.confirmFestival = undefined
    if (request !== true) return
    const now = resources.time.get().seconds
    const seed = resources.grid.get().seed
    // 确认对「下一个节」生效：节刚过完的那阵也能提前确认下一年的
    const at = nextFestivalAt(now, seed)
    const state = resources.festival.get()
    // AGE II 起、截止前、本场没确认过
    if (resources.experience.get().state.age < 2) return
    if (now >= festivalDeadlineAt(calendarAt(at).year, seed)) return
    if (state.confirmedFor === at) return
    // 没人不过节：人头与金币费率都按确认这一刻算，一个人都没有就不收；口粮与柴先营地后仓库，金币只出营地
    const people = resources.villagers.get().length
    if (people === 0) return
    const cost = festivalCostOf(people, seed, calendarAt(at).year)
    const costs: ResourceCost[] = [
      { kind: 'food', amount: cost.food },
      { kind: 'wood', amount: cost.wood },
    ]
    const store = resources.storage.get()
    const stores = [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)]
    const paid = spendResources(stores, costs)
    if (paid === null || paid[0]!.coin < cost.coins) return
    resources.storage.set({
      ...store,
      camp: { ...paid[0]!, coin: paid[0]!.coin - cost.coins },
      warehouses: store.warehouses.map((warehouse, index) => ({
        ...warehouse,
        stock: paid[index + 1]!,
      })),
    })
    resources.festival.set({ ...state, confirmedFor: at })
  },
)

/** 到截止记「不办」、到点开席：一场只结一次 */
export const holdFestival = System(
  'Game/HoldFestival',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      sites: readResource(Sites),
      tech: readResource(Tech),
      villagers: writeResource(Villagers),
      festival: writeResource(Festival),
      experience: writeResource(Experience),
      chronicle: writeResource(Chronicle),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const cal = calendarAt(now)
    const seed = resources.grid.get().seed
    const at = festivalAt(cal.year, seed)
    const state = resources.festival.get()
    if (state.lastFestivalAt === at) return
    if (now < festivalDeadlineAt(cal.year, seed)) return
    const villagers = resources.villagers.get()
    if (state.confirmedFor !== at) {
      // 该办没办：AGE II 起罚心情；AGE I 没有这件事，没人也只留痕
      const missed = resources.experience.get().state.age >= 2 && villagers.length > 0
      if (missed) {
        resources.villagers.set(
          villagers.map((villager) => ({
            ...villager,
            mood: Math.min(Math.max(villager.mood + FESTIVAL_MOOD_MISSED, 0), 100),
          })),
        )
      }
      resources.festival.set({ ...state, lastFestivalAt: at, lastResult: missed ? 'missed' : null })
      return
    }
    if (now < at) return
    // 没人不过节：留痕不补办
    if (villagers.length === 0) {
      resources.festival.set({ ...state, lastFestivalAt: at, lastResult: null })
      return
    }
    // 开席：全镇心情、经验与镇志
    resources.villagers.set(
      villagers.map((villager) => ({
        ...villager,
        mood: Math.min(Math.max(villager.mood + FESTIVAL_MOOD, 0), 100),
      })),
    )
    resources.experience.set(
      grantExperience(resources.experience.get(), resources.sites.get(), resources.tech.get(), {
        reason: 'festival',
        amount: FESTIVAL_XP,
      }),
    )
    const chronicle = resources.chronicle.get()
    resources.chronicle.set({ ...chronicle, festivals: chronicle.festivals + 1 })
    resources.festival.set({ ...state, lastFestivalAt: at, lastResult: 'grand' })
  },
)
