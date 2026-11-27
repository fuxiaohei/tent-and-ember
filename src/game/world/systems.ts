/**
 * 世界的系统与顺序。
 */
import { System, readResource, schedule, service, writeResource } from '@src/ecs'
import { PLACEABLE_BUILDING, campBuildBlock } from '@src/game/core/construction'
import { advanceGameSeconds } from '@src/game/core/gameTime'
import { HostInput, Sites, Tiles, Time } from '@src/game/world/schema'

/**
 * 时间往前推一帧：现实 1 秒 = 游戏 10 分钟 × 倍率。
 * `realSeconds` / `speed` 读完清零 —— 漏清会让同一段现实时间或同一次换档重复生效。
 */
export const advanceTime = System(
  'Game/AdvanceTime',
  {
    resources: { time: writeResource(Time) },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const requestedSpeed = services.input.speed
    services.input.speed = undefined
    const realSeconds = services.input.realSeconds
    services.input.realSeconds = 0

    const time = resources.time.get()
    const speed = requestedSpeed ?? time.speed
    const seconds = advanceGameSeconds(time.seconds, realSeconds, speed)
    if (seconds !== time.seconds || speed !== time.speed) {
      resources.time.set({ seconds, speed })
    }
  },
)

/**
 * 落一座营地：读完 `place` 就地清空；不能造就当没点。
 *
 * 规则在 `core/construction.ts`：陆地、无树石、还没营地。阶段与进度不存，
 * 读模型按动工时刻现算。
 */
export const placeCamp = System(
  'Game/PlaceCamp',
  {
    resources: {
      tiles: readResource(Tiles),
      sites: writeResource(Sites),
      time: readResource(Time),
    },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const coord = services.input.place
    if (coord === undefined) return
    services.input.place = undefined
    const sites = resources.sites.get()
    if (campBuildBlock(resources.tiles.get().get(coord), sites.length > 0) !== null) return
    resources.sites.set([
      ...sites,
      { building: PLACEABLE_BUILDING, coord, startedAt: resources.time.get().seconds },
    ])
  },
)

export const gameSchedule = schedule(advanceTime, placeCamp)
