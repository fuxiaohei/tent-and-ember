/**
 * 请愿：到点提下一条（摇人摇题），愿望了结 —— 实现有奖、落空罚心情。
 * 一条且只有一条；`festival` 愿望在那场节没办成时当场落空，不等 `dueAt`。
 */
import { System, readResource, writeResource } from '@src/ecs'
import {
  DAY_GAME_SECONDS,
  PETITION_FAIL_MOOD,
  PETITION_FIRST_GAME_SECONDS,
  PETITION_GAP_GAME_SECONDS,
  PETITION_HOUR,
  PETITION_MOOD,
  PETITION_XP,
} from '@src/game/core/balance'
import {
  isCampBuilding,
  stageAt,
  totalGameSecondsOf,
} from '@src/game/core/construction'
import { grantExperience } from '@src/game/core/experience'
import { calendarAt, festivalDeadlineAt, nextFestivalAt } from '@src/game/core/gameTime'
import {
  petitionFallAt,
  petitionFulfilled,
  petitionNodeAfter,
  petitionOf,
  petitionPoolOf,
  type PetitionWorld,
} from '@src/game/core/petition'
import type { Villager } from '@src/game/core/villagers'
import {
  Chronicle,
  Experience,
  Festival,
  Grid,
  MealPlan,
  Petitions,
  Plantations,
  Sites,
  Storage,
  Tech,
  Time,
  Villagers,
} from '@src/game/world/schema'

/** 心情涨跌（clamp 0/100）：`ids` 是只动哪几个人，`null` = 全镇 */
const shiftMood = (
  villagers: readonly Villager[],
  ids: ReadonlySet<number> | null,
  delta: number,
): readonly Villager[] =>
  villagers.map((villager) =>
    ids === null || ids.has(villager.id)
      ? { ...villager, mood: Math.min(Math.max(villager.mood + delta, 0), 100) }
      : villager,
  )

/** Town 面板之外的第二条叙事线：愿望的提出与了结都记在这里 */
export const settlePetitions = System(
  'Game/SettlePetitions',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      sites: readResource(Sites),
      storage: readResource(Storage),
      mealPlan: readResource(MealPlan),
      plantations: readResource(Plantations),
      tech: readResource(Tech),
      festival: readResource(Festival),
      villagers: writeResource(Villagers),
      experience: writeResource(Experience),
      chronicle: writeResource(Chronicle),
      petitions: writeResource(Petitions),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const seed = resources.grid.get().seed
    const sites = resources.sites.get()
    // 节点还没定：营地建成次日的提出钟点定第一条（老档过期就顺到下一个节点）；定完同拍接着走
    let state = resources.petitions.get()
    if (state.nextAt === null) {
      const camp = sites.find(
        (site) => isCampBuilding(site.building) && stageAt(site, now) === 'finished',
      )
      if (camp === undefined || camp.startedAt === null) return
      const builtAt = camp.startedAt + totalGameSecondsOf(camp.building)
      const day = Math.floor(builtAt / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
      const first = day + PETITION_FIRST_GAME_SECONDS + PETITION_HOUR * 3600
      state = { ...state, nextAt: Math.max(first, petitionNodeAfter(now)) }
      resources.petitions.set(state)
    }
    const current = state.current
    if (current !== null) {
      const festival = resources.festival.get()
      const world: PetitionWorld = {
        built: sites
          .filter((site) => stageAt(site, now) === 'finished')
          .map((site) => site.building),
        mealChoices: resources.mealPlan.get().choices,
        crops: resources.plantations.get().map((farm) => farm.crop),
        festival,
        seed,
      }
      // 实现先于落空：同一个时刻两头都够，按实现了结
      const done = petitionFulfilled(current, world)
      const fallAt = petitionFallAt(current, seed, festival.confirmedFor)
      if (!done && now < fallAt) return
      // 了结时刻：实现看这一拍、落空看到点那一刻
      const settledAt = done ? now : fallAt
      if (done) {
        resources.experience.set(
          grantExperience(resources.experience.get(), sites, resources.tech.get(), {
            reason: 'petition',
            amount: PETITION_XP,
          }),
        )
        const chronicle = resources.chronicle.get()
        resources.chronicle.set({ ...chronicle, petitions: chronicle.petitions + 1 })
        resources.villagers.set(shiftMood(resources.villagers.get(), null, PETITION_MOOD))
      } else {
        // 落空只罚提的那个人；人不在了就跳过
        const id = current.villagerId
        const villagers = resources.villagers.get()
        if (villagers.some((villager) => villager.id === id)) {
          resources.villagers.set(shiftMood(villagers, new Set([id]), PETITION_FAIL_MOOD))
        }
      }
      resources.petitions.set({
        current: null,
        nextAt: petitionNodeAfter(settledAt + PETITION_GAP_GAME_SECONDS),
        last: { petition: current, result: done ? 'done' : 'fall' },
      })
      return
    }
    // 没愿望：到点提下一条
    const raiseAt = state.nextAt
    if (raiseAt === null || now < raiseAt) return
    const store = resources.storage.get()
    const smokedFish =
      store.camp['smoked-fish'] +
      store.warehouses.reduce((sum, warehouse) => sum + warehouse.stock['smoked-fish'], 0)
    const festival = resources.festival.get()
    const festivalAtNext = nextFestivalAt(now, seed)
    const age = resources.experience.get().state.age
    const pool = petitionPoolOf({
      age,
      techs: resources.tech.get()?.owned ?? [],
      present: sites.map((site) =>
        site.building === 'timber-camp'
          ? 'lumber-camp'
          : site.building === 'stone-yard'
            ? 'quarry'
            : site.building,
      ),
      mealChoices: resources.mealPlan.get().choices,
      smokedFish,
      festival: {
        until: festivalAtNext - now,
        confirmed: festival.confirmedFor === festivalAtNext,
        open: now < festivalDeadlineAt(calendarAt(festivalAtNext).year, seed),
      },
      cornOwned: resources.tech.get()?.owned.includes('corn') ?? false,
      berryFarms: resources.plantations.get().filter((farm) => farm.crop === 'berry').length,
    })
    const petition = petitionOf(
      seed,
      raiseAt,
      pool,
      resources.villagers.get().map((villager) => villager.id),
    )
    resources.petitions.set({
      ...state,
      current: petition,
      // 池子空：这一期空着，到下一个节点再试
      nextAt:
        petition === null ? petitionNodeAfter(raiseAt + PETITION_GAP_GAME_SECONDS) : raiseAt,
    })
  },
)
