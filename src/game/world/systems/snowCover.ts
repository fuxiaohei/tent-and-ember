/**
 * 积雪：每个游戏整点按天气步进一次雪量（`core/snowCover.ts`）——
 * 下雪每游戏小时积 `SNOW_ACCUM_PER_HOUR`，其余天气每游戏小时化 `SNOW_MELT_PER_HOUR`，
 * 封顶 `SNOW_MAX`、归零为止。跨过的每个整点按当小时的天气走。
 *
 * 雪量只管「盖几件」；盖哪件由渲染按哈希挑（`snowCoveredAt`），不落名单。
 */
import { System, readResource, writeResource } from '@src/ecs'
import { calendarAt } from '@src/game/core/gameTime'
import { omenOf } from '@src/game/core/omen'
import { stepSnowLevel } from '@src/game/core/snowCover'
import { weatherAt } from '@src/game/core/weather'
import { Grid, SnowCover, Time } from '@src/game/world/schema'

/** 一游戏小时的秒数 */
const HOUR_SECONDS = 3600

export const updateSnowCover = System(
  'Game/SnowCover',
  {
    resources: {
      time: readResource(Time),
      grid: readResource(Grid),
      snowCover: writeResource(SnowCover),
    },
  },
  ({ resources }) => {
    const now = resources.time.get().seconds
    const state = resources.snowCover.get()
    const hourNow = Math.floor(now / HOUR_SECONDS) * HOUR_SECONDS
    if (hourNow <= state.hourAt) return
    const seed = resources.grid.get().seed
    let level = state.level
    let hourAt = state.hourAt
    for (; hourAt < hourNow; hourAt += HOUR_SECONDS) {
      const omen = omenOf(seed, calendarAt(hourAt).year)
      level = stepSnowLevel(level, weatherAt(seed, hourAt, omen).weather === 'snow')
    }
    resources.snowCover.set({ level, hourAt })
  },
)
