/**
 * 世界的系统与顺序。
 */
import { System, schedule, service, writeResource } from '@src/ecs'
import { HostInput, Time } from '@src/game/world/schema'

/**
 * 时间往前推一帧：1 现实秒 = 1 游戏秒。
 * 读完把 `realSeconds` 清零 —— 漏清会让同一段现实时间推进两次。
 */
export const advanceTime = System(
  'Game/AdvanceTime',
  {
    resources: { time: writeResource(Time) },
    services: { input: service(HostInput) },
  },
  ({ resources, services }) => {
    const realSeconds = services.input.realSeconds
    services.input.realSeconds = 0
    if (!Number.isFinite(realSeconds) || realSeconds <= 0) return
    const time = resources.time.get()
    resources.time.set({ seconds: time.seconds + realSeconds })
  },
)

export const gameSchedule = schedule(advanceTime)
