/**
 * 税收：Taxation 买下后每天 12:00 按人口结算 —— 每 5 人 2 金币，余数不收。
 *
 * 只产出数据，不碰仓储；金币入营地由 `world/systems/tax.ts` 做。
 */
import {
  DAY_GAME_SECONDS,
  TAX_COINS_PER_GROUP,
  TAX_PEOPLE_PER_GROUP,
  TAX_SETTLE_HOUR,
} from '@src/game/core/balance'

/** 人口按每 5 人一组折成当天税收：24 人算 20 人，8 金币 */
export function taxCoinsOf(people: number): number {
  const groups = Math.floor(Math.max(0, people) / TAX_PEOPLE_PER_GROUP)
  return groups * TAX_COINS_PER_GROUP
}

/** `now` 之前（含）最近的一个 12:00：买科技时当起点，结算时当到今天为止的边界 */
export function taxGateAt(now: number): number {
  const day = Math.floor(now / DAY_GAME_SECONDS) * DAY_GAME_SECONDS
  const gate = day + TAX_SETTLE_HOUR * 3600
  return now >= gate ? gate : gate - DAY_GAME_SECONDS
}
