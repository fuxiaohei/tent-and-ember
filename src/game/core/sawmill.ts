/**
 * 锯木厂加工：木头换木板的纯规则，世界侧只管调度与仓储收付。
 *
 * 节奏复用采集的计时口径（`gatherPointsBetween`），原料 / 产品各自封顶；
 * 补料来源在 `core/hex/delivery.ts` 的 `pickStockSource`，扣账在世界侧执行。
 */
import {
  GATHER_CAPACITY,
  SAWMILL_PROCESS_GAME_SECONDS_IDLE,
  SAWMILL_PROCESS_GAME_SECONDS_WORK,
  workHoursOf,
} from '@src/game/core/balance'
import {
  gatherPointsBetween,
  type ProcessTiming,
} from '@src/game/core/hex/harvest'
import type { ProcessRecipe } from '@src/game/core/resources'
import type { SawmillWork } from '@src/game/world/schema'

/** 锯木配方：每块板吃 2 木 */
export const SAWMILL_RECIPE: ProcessRecipe = { output: 'plank', inputs: { wood: 2 } }

const WOOD_PER_PLANK = SAWMILL_RECIPE.inputs.wood ?? 0

/** 加工节奏：工作时段 3 小时一块板，其余 6 小时 */
export const SAWMILL_TIMING: ProcessTiming = {
  workHours: workHoursOf('sawmill'),
  workSeconds: SAWMILL_PROCESS_GAME_SECONDS_WORK,
  idleSeconds: SAWMILL_PROCESS_GAME_SECONDS_IDLE,
}

/**
 * 结算一段加工：原料够就出板（每块吃 2 木），产品仓满就停；有效工时乘 `rate`（效率系数，缺省 1）。
 * 停着的时间不补成产量，料断了 / 满仓时半块板的进度不留。什么都没变就原样交回。
 */
export function stepTimber(work: SawmillWork, now: number, rate = 1): SawmillWork {
  if (now === work.lastAt) return work
  if (work.raw < WOOD_PER_PLANK || work.stored >= GATHER_CAPACITY) {
    return { ...work, lastAt: now }
  }
  let progress = work.progress + gatherPointsBetween(SAWMILL_TIMING, work.lastAt, now, rate)
  let raw = work.raw
  let stored = work.stored
  while (progress >= 1 && raw >= WOOD_PER_PLANK && stored < GATHER_CAPACITY) {
    progress -= 1
    raw -= WOOD_PER_PLANK
    stored += 1
  }
  if (raw < WOOD_PER_PLANK || stored >= GATHER_CAPACITY) progress = 0
  return { ...work, raw, stored, progress, lastAt: now }
}
