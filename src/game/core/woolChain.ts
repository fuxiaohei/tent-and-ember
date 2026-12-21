/**
 * 羊毛链纯规则：牧场被动产毛（无原料）、织坊 4 羊毛 → 1 布。
 * 节奏复用采集计时口径（`gatherPointsBetween`）；世界侧只管调度与仓储收付。
 * 简单版：不接补料车 / 原料仓 / 产品缓冲，产出直接进全局仓储（世界侧按仓容夹取），
 * 织坊在转换时从全局仓储扣羊毛。
 */
import {
  LOOM_PROCESS_GAME_SECONDS_IDLE,
  LOOM_PROCESS_GAME_SECONDS_WORK,
  RANCH_WOOL_GAME_SECONDS_IDLE,
  RANCH_WOOL_GAME_SECONDS_WORK,
  workHoursOf,
} from '@src/game/core/balance'
import { gatherPointsBetween, type ProcessTiming } from '@src/game/core/hex/harvest'
import type { ProcessRecipe } from '@src/game/core/resources'
import type { LoomWork, RanchWork } from '@src/game/world/schema'

/** 织坊配方：每块布吃 4 羊毛 */
export const LOOM_RECIPE: ProcessRecipe = { output: 'cloth', inputs: { wool: 4 } }
const WOOL_PER_CLOTH = LOOM_RECIPE.inputs.wool ?? 0

/** 牧场产毛节奏：工作时段约 10 羊毛/日，闲时减半 */
export const RANCH_TIMING: ProcessTiming = {
  workHours: workHoursOf('ranch'),
  workSeconds: RANCH_WOOL_GAME_SECONDS_WORK,
  idleSeconds: RANCH_WOOL_GAME_SECONDS_IDLE,
}

/** 织坊加工节奏：昼夜两档同砖窑 */
export const LOOM_TIMING: ProcessTiming = {
  workHours: workHoursOf('loom'),
  workSeconds: LOOM_PROCESS_GAME_SECONDS_WORK,
  idleSeconds: LOOM_PROCESS_GAME_SECONDS_IDLE,
}

/** 牧场结算一段：攒满 1 出 1 羊毛（无原料）；`headroom` 是仓储还能收多少，满就停、半格进度不留 */
export function stepRanch(
  work: RanchWork,
  now: number,
  rate = 1,
  headroom: number,
): { readonly work: RanchWork; readonly wool: number } {
  if (now === work.lastAt) return { work, wool: 0 }
  let progress = work.progress + gatherPointsBetween(RANCH_TIMING, work.lastAt, now, rate)
  let wool = 0
  while (progress >= 1 && wool < headroom) {
    progress -= 1
    wool += 1
  }
  if (wool >= headroom) progress = 0
  return { work: { ...work, progress, lastAt: now }, wool }
}

/** 织坊结算一段：羊毛够 4 就出布；可用羊毛与仓容由世界侧读入，扣账 / 收货也在世界侧 */
export function stepLoom(
  work: LoomWork,
  now: number,
  rate = 1,
  woolAvailable: number,
  headroom: number,
): { readonly work: LoomWork; readonly woolUsed: number; readonly cloth: number } {
  if (now === work.lastAt) return { work, woolUsed: 0, cloth: 0 }
  let progress = work.progress + gatherPointsBetween(LOOM_TIMING, work.lastAt, now, rate)
  let woolLeft = woolAvailable
  let cloth = 0
  while (progress >= 1 && woolLeft >= WOOL_PER_CLOTH && cloth < headroom) {
    progress -= 1
    woolLeft -= WOOL_PER_CLOTH
    cloth += 1
  }
  if (woolLeft < WOOL_PER_CLOTH || cloth >= headroom) progress = 0
  return { work: { ...work, progress, lastAt: now }, woolUsed: woolAvailable - woolLeft, cloth }
}