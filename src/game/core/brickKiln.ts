/**
 * 砖窑烧砖：木头 + 黏土换砖的纯规则，世界侧只管调度与仓储收付。
 *
 * 节奏复用采集的计时口径（`gatherPointsBetween`），原料 / 产品各自封顶；
 * 补料只回答「这一趟补哪种原料」，来源挑选在 `core/hex/delivery.ts` 的 `pickStockSource`，
 * 扣账在世界侧执行。原料仓上限与补料节奏与熏鱼坊同款（`SMOKEHOUSE_*`）。
 */
import {
  BRICK_KILN_PROCESS_GAME_SECONDS_IDLE,
  BRICK_KILN_PROCESS_GAME_SECONDS_WORK,
  GATHER_CAPACITY,
  SMOKEHOUSE_FETCH_AT,
  workHoursOf,
} from '@src/game/core/balance'
import { gatherPointsBetween, type ProcessTiming } from '@src/game/core/hex/harvest'
import type { ProcessRecipe } from '@src/game/core/resources'
import type { BrickKilnWork } from '@src/game/world/schema'

/** 砖窑配方：每块砖吃 2 木头 + 2 黏土 */
export const BRICK_KILN_RECIPE: ProcessRecipe = {
  output: 'brick',
  inputs: { wood: 2, clay: 2 },
}

const WOOD_PER_BRICK = BRICK_KILN_RECIPE.inputs.wood ?? 0
const CLAY_PER_BRICK = BRICK_KILN_RECIPE.inputs.clay ?? 0

/** 加工节奏：工作时段 4.5 小时一块砖，其余 9 小时 */
export const BRICK_KILN_TIMING: ProcessTiming = {
  workHours: workHoursOf('brick-kiln'),
  workSeconds: BRICK_KILN_PROCESS_GAME_SECONDS_WORK,
  idleSeconds: BRICK_KILN_PROCESS_GAME_SECONDS_IDLE,
}

/**
 * 结算一段加工：两种原料各够 2 就出砖（每块吃 2 木头 + 2 黏土），产品仓满就停；
 * 有效工时乘 `rate`（效率系数，缺省 1）。
 * 停着的时间不补成产量，任一料断了 / 满仓时半块的进度不留。什么都没变就原样交回。
 */
export function stepBrick(work: BrickKilnWork, now: number, rate = 1): BrickKilnWork {
  if (now === work.lastAt) return work
  if (
    work.rawWood < WOOD_PER_BRICK ||
    work.rawClay < CLAY_PER_BRICK ||
    work.stored >= GATHER_CAPACITY
  ) {
    return { ...work, lastAt: now }
  }
  let progress = work.progress + gatherPointsBetween(BRICK_KILN_TIMING, work.lastAt, now, rate)
  let rawWood = work.rawWood
  let rawClay = work.rawClay
  let stored = work.stored
  while (
    progress >= 1 &&
    rawWood >= WOOD_PER_BRICK &&
    rawClay >= CLAY_PER_BRICK &&
    stored < GATHER_CAPACITY
  ) {
    progress -= 1
    rawWood -= WOOD_PER_BRICK
    rawClay -= CLAY_PER_BRICK
    stored += 1
  }
  if (rawWood < WOOD_PER_BRICK || rawClay < CLAY_PER_BRICK || stored >= GATHER_CAPACITY) {
    progress = 0
  }
  return { ...work, rawWood, rawClay, stored, progress, lastAt: now }
}

/**
 * 这一趟补哪种原料：低于门槛且拿得出一车的里挑存量最低的，平手先木后黏土；
 * 只搬得出手一种就搬它，一种都挑不出交回 `null`。
 */
export function pickFetchKind(
  work: BrickKilnWork,
  fetchable: { readonly wood: boolean; readonly clay: boolean },
): 'wood' | 'clay' | null {
  let pick: 'wood' | 'clay' | null = null
  let pickRaw = 0
  for (const kind of ['wood', 'clay'] as const) {
    const raw = kind === 'wood' ? work.rawWood : work.rawClay
    if (!fetchable[kind] || raw >= SMOKEHOUSE_FETCH_AT) continue
    if (pick === null || raw < pickRaw) {
      pick = kind
      pickRaw = raw
    }
  }
  return pick
}
