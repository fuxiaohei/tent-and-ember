import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import { taxCoinsOf, taxGateAt } from '@src/game/core/tax'

/** 第 `day` 天（0 起）的 12:00 */
const noonOf = (day: number): number => day * DAY_GAME_SECONDS + 12 * 3600

describe('税收', () => {
  it('每 5 人一组、余数不收：4 人 0、24 人 8', () => {
    expect([0, 4, 5, 9, 10, 24].map(taxCoinsOf)).toEqual([0, 0, 2, 2, 4, 8])
  })

  it('负数当没人、小数向下取整，不会倒扣', () => {
    expect([taxCoinsOf(-3), taxCoinsOf(7.9)]).toEqual([0, 2])
  })

  it('结算点是最近一个 12:00：11:59 算前一天，12:00 与 12:01 算当天', () => {
    const day = 3 * DAY_GAME_SECONDS
    expect([
      taxGateAt(day + 11 * 3600 + 59 * 60),
      taxGateAt(day + 12 * 3600),
      taxGateAt(day + 12 * 3600 + 60),
    ]).toEqual([noonOf(2), noonOf(3), noonOf(3)])
  })
})
