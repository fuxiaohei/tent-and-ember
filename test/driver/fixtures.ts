/**
 * 驱动层测试的公共夹具。
 */
import { EXPERIENCE_MAX, GREAT_CAMP_UPGRADE_COST } from '@src/game/core/balance'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameDriver, type GameEvent } from '@src/game/driver'
import { createGameWorld } from '@src/game/world/gameWorld'
import { advanceTo, openCamp, placeCamp } from '../world/harness'

export function makeDriver(startSeconds = 0) {
  const events: GameEvent[] = []
  const driver = createGameDriver({
    frame: GRID_FRAME,
    startSeconds,
    onEvent: (event) => events.push(event),
  })
  return { driver, events }
}

/** 大营已建成、经验满格、资源正好够建镇：验 `town-founded` 那一拍 */
export function greatCampReady(): ReturnType<ReturnType<typeof createGameWorld>['save']> {
  const base = createGameWorld({
    frame: GRID_FRAME,
    startSeconds: 3000,
    resources: { ...EMPTY_RESOURCES, wood: 100, stone: 20, food: 400 },
  })
  placeCamp(base, openCamp(base.view()))
  const beforeUpgrade = base.save()
  const world = createGameWorld({
    frame: GRID_FRAME,
    save: {
      ...beforeUpgrade,
      experience: { ...beforeUpgrade.experience!, value: EXPERIENCE_MAX },
    },
  })
  world.input.upgradeCamp = true
  world.tick()
  advanceTo(world, world.view().seconds + totalGameSecondsOf('grand-camp'))
  const save = world.save()
  return {
    ...save,
    experience: { ...save.experience!, value: EXPERIENCE_MAX },
    // 结算对齐此刻、先记木材 / 木板里程碑：这一拍不因送经验把 100 夹回 AGE II 上限
    consumption: { ...save.consumption, lastMealAt: save.seconds },
    chronicle: {
      ...save.chronicle!,
      milestones: [
        ...(save.chronicle?.milestones ?? []),
        { id: 'wood-stock', at: 0 },
        { id: 'plank-stock', at: 0 },
      ],
    },
    storage: { ...save.storage, camp: { ...EMPTY_RESOURCES, ...GREAT_CAMP_UPGRADE_COST } },
  }
}
