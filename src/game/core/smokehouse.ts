/**
 * 熏鱼坊加工：鱼 + 木头换熏鱼的纯规则，世界侧只管调度与仓储收付。
 *
 * 节奏复用采集的计时口径（`gatherPointsBetween`），原料 / 产品各自封顶；
 * 补料只回答「这一趟补哪种原料」，来源挑选在 `core/hex/delivery.ts` 的 `pickStockSource`，
 * 扣账在世界侧执行。
 */
import {
  GATHER_CAPACITY,
  SMOKEHOUSE_FETCH_AT,
  SMOKEHOUSE_PROCESS_GAME_SECONDS_IDLE,
  SMOKEHOUSE_PROCESS_GAME_SECONDS_WORK,
  workHoursOf,
} from '@src/game/core/balance'
import {
  gatherPointsBetween,
  type ProcessTiming,
} from '@src/game/core/hex/harvest'
import type { ProcessRecipe } from '@src/game/core/resources'
import type { SmokehouseWork } from '@src/game/world/schema'

/** 熏鱼配方：每条吃 1 鱼 + 1 木 */
export const SMOKEHOUSE_RECIPE: ProcessRecipe = {
  output: 'smoked-fish',
  inputs: { wood: 1, fish: 1 },
}

const WOOD_PER_SMOKE = SMOKEHOUSE_RECIPE.inputs.wood ?? 0
const FISH_PER_SMOKE = SMOKEHOUSE_RECIPE.inputs.fish ?? 0

/** 加工节奏：工作时段 3 小时一条熏鱼，其余 6 小时 */
export const SMOKEHOUSE_TIMING: ProcessTiming = {
  workHours: workHoursOf('smokehouse'),
  workSeconds: SMOKEHOUSE_PROCESS_GAME_SECONDS_WORK,
  idleSeconds: SMOKEHOUSE_PROCESS_GAME_SECONDS_IDLE,
}

/**
 * 结算一段加工：两种原料各够 1 就出熏鱼（每条吃 1 鱼 + 1 木头），产品仓满就停；
 * 有效工时乘 `rate`（效率系数，缺省 1）。
 * 停着的时间不补成产量，任一料断了 / 满仓时半条的进度不留。什么都没变就原样交回。
 */
export function stepSmoke(work: SmokehouseWork, now: number, rate = 1): SmokehouseWork {
  if (now === work.lastAt) return work
  if (work.rawWood < WOOD_PER_SMOKE || work.rawFish < FISH_PER_SMOKE || work.stored >= GATHER_CAPACITY) {
    return { ...work, lastAt: now }
  }
  let progress = work.progress + gatherPointsBetween(SMOKEHOUSE_TIMING, work.lastAt, now, rate)
  let rawWood = work.rawWood
  let rawFish = work.rawFish
  let stored = work.stored
  while (
    progress >= 1 &&
    rawWood >= WOOD_PER_SMOKE &&
    rawFish >= FISH_PER_SMOKE &&
    stored < GATHER_CAPACITY
  ) {
    progress -= 1
    rawWood -= WOOD_PER_SMOKE
    rawFish -= FISH_PER_SMOKE
    stored += 1
  }
  if (rawWood < WOOD_PER_SMOKE || rawFish < FISH_PER_SMOKE || stored >= GATHER_CAPACITY) progress = 0
  return { ...work, rawWood, rawFish, stored, progress, lastAt: now }
}

/**
 * 这一趟补哪种原料：低于门槛且拿得出一车的里挑存量最低的，平手先木后鱼；
 * 只搬得出手一种就搬它，一种都挑不出交回 `null`。
 */
export function pickFetchKind(
  work: SmokehouseWork,
  fetchable: { readonly wood: boolean; readonly fish: boolean },
): 'wood' | 'fish' | null {
  let pick: 'wood' | 'fish' | null = null
  let pickRaw = 0
  for (const kind of ['wood', 'fish'] as const) {
    const raw = kind === 'wood' ? work.rawWood : work.rawFish
    if (!fetchable[kind] || raw >= SMOKEHOUSE_FETCH_AT) continue
    if (pick === null || raw < pickRaw) {
      pick = kind
      pickRaw = raw
    }
  }
  return pick
}
