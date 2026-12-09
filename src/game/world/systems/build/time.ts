/**
 * 时间推进、落建筑、暂停与营地升级：都是在输入那一 tick 就地结算的系统。
 */
import { System, readResource, service, writeResource } from '@src/ecs'

import { isPausable, stageAt } from '@src/game/core/construction'

import { advanceGameSeconds } from '@src/game/core/gameTime'
import { sameCoord } from '@src/game/core/hex/coords'

import { HostInput, Sites, Time } from '@src/game/world/schema'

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
      resources.time.set({ seconds, speed, lastAt: time.seconds })
    }
  },
)

/**
 * 暂停 / 恢复一座建成的生产建筑：只翻开关，工人由 `assignJobs` 统一清 / 补。
 * 在途车没回来之前 `assignJobs` 先不动人。
 */
export const setSitePause = System(
  'Game/SetSitePause',
  {
    resources: { sites: writeResource(Sites), time: readResource(Time) },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const request = services.input.sitePause
    services.input.sitePause = undefined
    if (request === undefined) return
    const sites = resources.sites.get()
    const index = sites.findIndex((site) => sameCoord(site.coord, request.coord))
    if (index < 0) return
    const site = sites[index]!
    if (!isPausable(site.building) || stageAt(site, resources.time.get().seconds) !== 'finished') {
      return
    }
    if (site.paused === request.paused) return
    resources.sites.set(
      sites.map((current, at) => (at === index ? { ...current, paused: request.paused } : current)),
    )
  },
)
