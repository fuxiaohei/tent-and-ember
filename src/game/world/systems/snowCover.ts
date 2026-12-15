/**
 * 积雪：每个游戏整点按天气步进一次雪量（`core/snowCover.ts`）——
 * 下雪每游戏小时积 `SNOW_ACCUM_PER_HOUR`，其余天气每游戏小时化 `SNOW_MELT_PER_HOUR`，
 * 封顶 `SNOW_MAX`、归零为止。跨过的每个整点按当小时的天气走。
 *
 * 雪量只管「盖几件」；盖哪件由渲染按哈希挑（`snowCoveredAt`），不落名单。
 */
import { System, readResource, service, writeResource } from '@src/ecs'
import { SNOW_MAX } from '@src/game/core/balance'
import { calendarAt } from '@src/game/core/gameTime'
import { omenOf } from '@src/game/core/omen'
import { stepSnowLevel } from '@src/game/core/snowCover'
import { weatherAt } from '@src/game/core/weather'
import { Grid, HostInput, SnowCover, Time } from '@src/game/world/schema'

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
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const now = resources.time.get().seconds
    const state = resources.snowCover.get()
    const hourNow = Math.floor(now / HOUR_SECONDS) * HOUR_SECONDS
    // 调试栏钉住天气 = 雪量直接到位（预览用）；松开回自动档再按天气过程走规则
    const pin = services.input.weatherPin ?? null
    if (pin !== null) {
      const level = pin === 'snow' ? SNOW_MAX : 0
      if (level !== state.level || hourNow !== state.hourAt) {
        resources.snowCover.set({ level, hourAt: hourNow })
      }
      return
    }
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
