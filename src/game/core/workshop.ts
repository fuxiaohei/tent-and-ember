/**
 * 工坊打工具：木头 + 金属换工具的纯规则，世界侧只管调度与仓储收付。
 *
 * 节奏复用采集的计时口径（`gatherPointsBetween`），原料 / 产品各自封顶；
 * 补料只回答「这一趟补哪种原料」，来源挑选在 `core/hex/delivery.ts` 的 `pickStockSource`，
 * 扣账在世界侧执行。原料仓上限与补料节奏与熏鱼坊同款（`SMOKEHOUSE_*`）。
 */
import {
  GATHER_CAPACITY,
  SMOKEHOUSE_FETCH_AT,
  WORKSHOP_PROCESS_GAME_SECONDS_IDLE,
  WORKSHOP_PROCESS_GAME_SECONDS_WORK,
  workHoursOf,
} from '@src/game/core/balance'
import { gatherPointsBetween, type ProcessTiming } from '@src/game/core/hex/harvest'
import type { ProcessRecipe } from '@src/game/core/resources'
import type { WorkshopWork } from '@src/game/world/schema'

/** 工坊配方：每件工具吃 2 木头 + 2 金属 */
export const WORKSHOP_RECIPE: ProcessRecipe = {
  output: 'tools',
  inputs: { wood: 2, metal: 2 },
}

const WOOD_PER_TOOL = WORKSHOP_RECIPE.inputs.wood ?? 0
const METAL_PER_TOOL = WORKSHOP_RECIPE.inputs.metal ?? 0

/** 加工节奏：与砖窑同速，工作时段 4.5 小时一件工具，其余 9 小时 */
export const WORKSHOP_TIMING: ProcessTiming = {
  workHours: workHoursOf('workshop'),
  workSeconds: WORKSHOP_PROCESS_GAME_SECONDS_WORK,
  idleSeconds: WORKSHOP_PROCESS_GAME_SECONDS_IDLE,
}

/**
 * 结算一段加工：两种原料各够 2 就出工具（每件吃 2 木头 + 2 金属），产品仓满就停；
 * 有效工时乘 `rate`（效率系数，缺省 1）。
 * 停着的时间不补成产量，任一料断了 / 满仓时半件的进度不留。什么都没变就原样交回。
 */
export function stepTool(work: WorkshopWork, now: number, rate = 1): WorkshopWork {
  if (now === work.lastAt) return work
  if (work.rawWood < WOOD_PER_TOOL || work.rawMetal < METAL_PER_TOOL || work.stored >= GATHER_CAPACITY) {
    return { ...work, lastAt: now }
  }
  let progress = work.progress + gatherPointsBetween(WORKSHOP_TIMING, work.lastAt, now, rate)
  let rawWood = work.rawWood
  let rawMetal = work.rawMetal
  let stored = work.stored
  while (
    progress >= 1 &&
    rawWood >= WOOD_PER_TOOL &&
    rawMetal >= METAL_PER_TOOL &&
    stored < GATHER_CAPACITY
  ) {
    progress -= 1
    rawWood -= WOOD_PER_TOOL
    rawMetal -= METAL_PER_TOOL
    stored += 1
  }
  if (rawWood < WOOD_PER_TOOL || rawMetal < METAL_PER_TOOL || stored >= GATHER_CAPACITY) progress = 0
  return { ...work, rawWood, rawMetal, stored, progress, lastAt: now }
}

/**
 * 这一趟补哪种原料：低于门槛且拿得出一车的里挑存量最低的，平手先木后金属；
 * 只搬得出手一种就搬它，一种都挑不出交回 `null`。
 */
export function pickFetchKind(
  work: WorkshopWork,
  fetchable: { readonly wood: boolean; readonly metal: boolean },
): 'wood' | 'metal' | null {
  let pick: 'wood' | 'metal' | null = null
  let pickRaw = 0
  for (const kind of ['wood', 'metal'] as const) {
    const raw = kind === 'wood' ? work.rawWood : work.rawMetal
    if (!fetchable[kind] || raw >= SMOKEHOUSE_FETCH_AT) continue
    if (pick === null || raw < pickRaw) {
      pick = kind
      pickRaw = raw
    }
  }
  return pick
}
