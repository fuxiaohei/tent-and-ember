/**
 * 锯木厂加工：木头换木板的纯规则，世界侧只管调度与仓储收付。
 *
 * 节奏复用采集的计时口径（`gatherPointsBetween`），原料 / 产品各自封顶；
 * 补料只回答「从哪座仓储搬」，扣账在世界侧执行。
 */
import {
  GATHER_CAPACITY,
  SAWMILL_FETCH_AMOUNT,
  SAWMILL_PROCESS_GAME_SECONDS_IDLE,
  SAWMILL_PROCESS_GAME_SECONDS_WORK,
  workHoursOf,
} from '@src/game/core/balance'
import { hexDistance, type TileCoord } from '@src/game/core/hex/coords'
import {
  gatherPointsBetween,
  type ProcessTiming,
} from '@src/game/core/hex/harvest'
import type { SawmillWork } from '@src/game/world/schema'

/** 加工节奏：工作时段 3 小时一块板，其余 6 小时 */
export const SAWMILL_TIMING: ProcessTiming = {
  workHours: workHoursOf('sawmill'),
  workSeconds: SAWMILL_PROCESS_GAME_SECONDS_WORK,
  idleSeconds: SAWMILL_PROCESS_GAME_SECONDS_IDLE,
}

/**
 * 结算一段加工：原料够就出板（每块吃 2 木），产品仓满就停；
 * 停着的时间不补成产量，料断了 / 满仓时半块板的进度不留。什么都没变就原样交回。
 */
export function stepTimber(work: SawmillWork, now: number): SawmillWork {
  if (now === work.lastAt) return work
  if (work.raw < 2 || work.stored >= GATHER_CAPACITY) {
    return { ...work, lastAt: now }
  }
  let progress = work.progress + gatherPointsBetween(SAWMILL_TIMING, work.lastAt, now)
  let raw = work.raw
  let stored = work.stored
  while (progress >= 1 && raw >= 2 && stored < GATHER_CAPACITY) {
    progress -= 1
    raw -= 2
    stored += 1
  }
  if (raw < 2 || stored >= GATHER_CAPACITY) progress = 0
  return { ...work, raw, stored, progress, lastAt: now }
}

/**
 * 补料来源：木头余额超过一车（`SAWMILL_FETCH_AMOUNT`）的仓储里取最近的，
 * 并列按 row、再按 col。所有仓储都拿不出一车就交回 `null`。
 */
export function pickWoodSource(
  coord: TileCoord,
  stores: readonly { readonly coord: TileCoord; readonly wood: number }[],
): TileCoord | null {
  let best: { readonly coord: TileCoord; readonly wood: number } | null = null
  for (const store of stores) {
    if (store.wood <= SAWMILL_FETCH_AMOUNT) continue
    if (best === null) {
      best = store
      continue
    }
    const distance = hexDistance(coord, store.coord)
    const bestDistance = hexDistance(coord, best.coord)
    if (distance !== bestDistance) {
      if (distance < bestDistance) best = store
      continue
    }
    if (store.coord.row !== best.coord.row) {
      if (store.coord.row < best.coord.row) best = store
      continue
    }
    if (store.coord.col < best.coord.col) best = store
  }
  return best === null ? null : best.coord
}
