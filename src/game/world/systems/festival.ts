/**
 * 节庆：每季 D3 18:00 结一场（一场只结一次）——按选的档扣账、付不起顺次降级，
 * 给全镇心情与经验、记镇志；一个村民都没有就不过节。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import {
  FESTIVAL_DAY,
  FESTIVAL_END_HOUR,
  FESTIVAL_GRAND_COINS,
  FESTIVAL_GRAND_FOOD,
  FESTIVAL_GRAND_FUEL,
  FESTIVAL_MOOD_CANCELLED,
  FESTIVAL_MOOD_GRAND,
  FESTIVAL_MOOD_SIMPLE,
  FESTIVAL_SIMPLE_FOOD,
  FESTIVAL_XP_GRAND,
  FESTIVAL_XP_SIMPLE,
} from '@src/game/core/balance'
import { grantExperience } from '@src/game/core/experience'
import { calendarAt, clockAt, festivalAt } from '@src/game/core/gameTime'
import { spendResources, type ResourceCost } from '@src/game/core/resources'
import {
  Chronicle,
  Experience,
  Festival,
  HostInput,
  Sites,
  Storage,
  Tech,
  Time,
  Villagers,
  type FestivalState,
} from '@src/game/world/schema'

/** Town 面板的节庆档单选：读这一帧的请求写进 `Festival`；没变不写 */
export const setFestivalChoice = System(
  'Game/SetFestivalChoice',
  {
    resources: { festival: writeResource(Festival) },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.festivalChoice
    services.input.festivalChoice = undefined
    if (request === undefined) return
    const current = resources.festival.get()
    if (current.choice === request) return
    resources.festival.set({ ...current, choice: request })
  },
)

export const holdFestival = System(
  'Game/HoldFestival',
  {
    resources: {
      time: readResource(Time),
      sites: readResource(Sites),
      tech: readResource(Tech),
      villagers: writeResource(Villagers),
      storage: writeResource(Storage),
      festival: writeResource(Festival),
      experience: writeResource(Experience),
      chronicle: writeResource(Chronicle),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const state = resources.festival.get()
    const cal = calendarAt(now)
    const at = festivalAt(cal.year, cal.season)
    if (now < at || state.lastFestivalAt === at) return
    // 进场太晚（旧档跨过这一天、或散场后才来）：当错过，留痕不补办
    if (cal.day !== FESTIVAL_DAY || clockAt(now).hours >= FESTIVAL_END_HOUR) {
      resources.festival.set({ ...state, lastFestivalAt: at, lastResult: null })
      return
    }
    const villagers = resources.villagers.get()
    // 没人不过节：这一天就当没有节，留个痕免得落完营地补办
    if (villagers.length === 0) {
      resources.festival.set({ ...state, lastFestivalAt: at, lastResult: null })
      return
    }
    const people = villagers.length
    const store = resources.storage.get()
    const stores = [store.camp, ...store.warehouses.map((warehouse) => warehouse.stock)]

    // 降级链：盛办付不起（含金币）降简办，简办也付不起就取消
    const grandCosts: ResourceCost[] = [
      { kind: 'food', amount: people * FESTIVAL_GRAND_FOOD },
      { kind: 'wood', amount: people * FESTIVAL_GRAND_FUEL },
    ]
    const simpleCosts: ResourceCost[] = [
      { kind: 'food', amount: people * FESTIVAL_SIMPLE_FOOD },
    ]
    let result: FestivalState['lastResult'] = 'cancelled'
    let paid: ReturnType<typeof spendResources> = null
    if (state.choice === 'grand') {
      const trial = spendResources(stores, grandCosts)
      if (trial !== null && trial[0]!.coin >= FESTIVAL_GRAND_COINS) {
        result = 'grand'
        paid = trial
      }
    }
    if (paid === null) {
      const trial = spendResources(stores, simpleCosts)
      if (trial !== null) {
        result = 'simple'
        paid = trial
      }
    }
    if (paid !== null) {
      // 金币只出营地；口粮与柴已经按「先营地后仓库」扣好
      const camp =
        result === 'grand'
          ? { ...paid[0]!, coin: paid[0]!.coin - FESTIVAL_GRAND_COINS }
          : paid[0]!
      resources.storage.set({
        ...store,
        camp,
        warehouses: store.warehouses.map((warehouse, index) => ({
          ...warehouse,
          stock: paid![index + 1]!,
        })),
      })
    }

    // 全镇心情、经验与镇志
    const moodDelta =
      result === 'grand'
        ? FESTIVAL_MOOD_GRAND
        : result === 'simple'
          ? FESTIVAL_MOOD_SIMPLE
          : FESTIVAL_MOOD_CANCELLED
    resources.villagers.set(
      villagers.map((villager) => ({
        ...villager,
        mood: Math.min(Math.max(villager.mood + moodDelta, 0), 100),
      })),
    )
    if (result !== 'cancelled') {
      resources.experience.set(
        grantExperience(resources.experience.get(), resources.sites.get(), resources.tech.get(), {
          reason: 'festival',
          amount: result === 'grand' ? FESTIVAL_XP_GRAND : FESTIVAL_XP_SIMPLE,
        }),
      )
    }
    const chronicle = resources.chronicle.get()
    resources.chronicle.set({
      ...chronicle,
      festivals: chronicle.festivals + (result === 'cancelled' ? 0 : 1),
      grandFestivals: chronicle.grandFestivals + (result === 'grand' ? 1 : 0),
    })
    resources.festival.set({ choice: state.choice, lastFestivalAt: at, lastResult: result })
  },
)
