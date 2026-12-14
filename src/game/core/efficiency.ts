/**
 * 效率：一座场子在岗工人的系数和 ÷ 满编 —— 对口 ×1.25 × 心情系数（0.3.2-3 接上，缺省恒 1）。
 * 在岗 = `arriveAt <= now`；没到岗的不计入，全组在途 / 空岗都是 0（人到岗才开工）。
 * 每结算现算，补人 / 走人下一帧就换；只产数据，不依赖 three / DOM。
 */
import {
  MACHINERY_PRODUCTION_MULTIPLIER,
  MOOD_RATE_CEIL,
  MOOD_RATE_FLOOR,
  MOOD_RATE_SPAN,
  TRAIT_MATCH_BONUS,
} from '@src/game/core/balance'
import { jobSlotsOf, type BuildWorker, type PlaceableBuilding } from '@src/game/core/construction'
import { traitMatches, traitOf, type Villager } from '@src/game/core/villagers'

/** 每个工人的效率系数：对口 ×1.25 × 心情系数 × 住址工具架加成 */
export function workerFactor(
  building: PlaceableBuilding,
  villager: Villager,
  moodRate = 1,
  homeBonus = 1,
): number {
  return (
    (traitMatches(traitOf(villager.seed), building) ? TRAIT_MATCH_BONUS : 1) *
    moodRate *
    homeBonus
  )
}

/** 机械科技的生产倍率：已买 machinery 是 1.1，没买是 1 */
export function machineryRateOf(owned: readonly string[] | undefined): number {
  return owned?.includes('machinery') ? MACHINERY_PRODUCTION_MULTIPLIER : 1
}

/** 心情系数：谷底 + 心情 ÷ 跨度，封顶天花板（0.5 ~ 1.25） */
export function moodRateOf(mood: number): number {
  return Math.min(MOOD_RATE_FLOOR + mood / MOOD_RATE_SPAN, MOOD_RATE_CEIL)
}

/** 一座场子的效率 = 在岗工人系数和 ÷ 满编（缺员减产：1 人干 2 人岗是半速）；没人到岗交 0 */
export function efficiencyOf(
  building: PlaceableBuilding,
  workers: readonly BuildWorker[],
  villagers: readonly Villager[],
  now: number,
  moodRateOf?: (villager: Villager) => number,
  homeBonusOf?: (villager: Villager) => number,
): number {
  let sum = 0
  let count = 0
  for (const worker of workers) {
    if (worker.arriveAt > now) continue
    const villager = villagers.find((each) => each.id === worker.id)
    if (villager === undefined) continue
    sum += workerFactor(building, villager, moodRateOf?.(villager) ?? 1, homeBonusOf?.(villager) ?? 1)
    count += 1
  }
  return count === 0 ? 0 : sum / jobSlotsOf(building)
}
