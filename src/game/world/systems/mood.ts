/**
 * 心情结算：逐拍把节拍记录里的缺额落到每个村民的心情上，用完清空。
 * 缺额的小时按比例扣、没缺的小时向基准线走（`core/mood.ts`）；一次 tick 补多拍也逐拍走。
 */
import { System, readResource, writeResource } from '@src/ecs'
import {
  HOME_LUXURY_AGE,
  MOOD_LOW,
  VILLAGER_FUEL_GAME_SECONDS,
  VILLAGER_MEAL_GAME_SECONDS,
  VILLAGER_MEAL_SETTLE_GAME_SECONDS,
  VILLAGER_WINTER_MEAL_GAME_SECONDS,
} from '@src/game/core/balance'
import { sameCoord } from '@src/game/core/hex/coords'
import { calendarAt } from '@src/game/core/gameTime'
import { moodBaseOf, moodHourOf, moodJitter } from '@src/game/core/mood'
import { isFrozenSeason } from '@src/game/core/season'
import { homeSupplyAt, luxuryMoodOf } from '@src/game/core/supplies'
import { Experience, Grid, MoodQueue, Sites, Supplies, Villagers } from '@src/game/world/schema'

export const settleMood = System(
  'Game/SettleMood',
  {
    resources: {
      grid: readResource(Grid),
      sites: readResource(Sites),
      villagers: writeResource(Villagers),
      moodQueue: writeResource(MoodQueue),
      supplies: readResource(Supplies),
      experience: readResource(Experience),
    },
  },
  ({ resources }) => {
    const beats = resources.moodQueue.get()
    if (beats.length === 0) return
    const seed = resources.grid.get().seed
    const sites = resources.sites.get()
    const homes = resources.supplies.get().homes
    const luxuryOn = resources.experience.get().state.age >= HOME_LUXURY_AGE
    let next = resources.villagers.get()
    let changed = false
    for (const beat of beats) {
      const winter = isFrozenSeason(calendarAt(beat.at).season)
      // 这一拍应吃的份额与应烧的份额：比例的分母，与 `Game/ConsumeResources` 同口径
      const mealShare =
        VILLAGER_MEAL_SETTLE_GAME_SECONDS /
        (winter ? VILLAGER_WINTER_MEAL_GAME_SECONDS : VILLAGER_MEAL_GAME_SECONDS)
      const fuelShare = VILLAGER_MEAL_SETTLE_GAME_SECONDS / VILLAGER_FUEL_GAME_SECONDS
      const misses = new Map(beat.misses.map((miss) => [miss.id, miss]))
      next = next.map((villager) => {
        const miss = misses.get(villager.id)
        const building =
          villager.workplace === null
            ? null
            : (sites.find((site) => sameCoord(site.coord, villager.workplace))?.building ?? null)
        const mood = moodHourOf(
          villager.mood,
          moodBaseOf(villager, building) +
            (luxuryOn ? luxuryMoodOf(homeSupplyAt(homes, villager.home), winter) : 0),
          miss === undefined ? 0 : miss.unfed / mealShare,
          miss === undefined ? 0 : miss.cold / fuelShare,
          moodJitter(seed, beat.at, villager.id),
        )
        // 挂进想走档的那拍记计时起点（已记就续着），回升清掉
        const leavingSince = mood <= MOOD_LOW ? (villager.leavingSince ?? beat.at) : null
        const same = mood === villager.mood && leavingSince === (villager.leavingSince ?? null)
        if (!same) changed = true
        return same ? villager : { ...villager, mood, leavingSince }
      })
    }
    resources.moodQueue.set([])
    if (changed) resources.villagers.set(next)
  },
)
