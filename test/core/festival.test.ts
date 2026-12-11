/**
 * 盛办花费：口粮 / 柴火按人头，金币按「种子 + 年份」摇人均费率。
 */
import { describe, expect, it } from 'vitest'
import { FESTIVAL_COIN_RATE } from '@src/game/core/balance'
import { festivalCostOf } from '@src/game/core/festival'

describe('盛办花费', () => {
  it('口粮柴火与人头成正比、金币是人头 × 年费率：同年同价、换年或换种子变价、钉在费率带内', () => {
    const cost = (year: number, seed = 77, people = 40) => festivalCostOf(people, seed, year)
    const base = cost(1)
    const double = cost(1, 77, 80)
    const [low, high] = FESTIVAL_COIN_RATE
    return expect({
      foodPerHead: double.food === base.food * 2,
      woodPerHead: double.wood === base.wood * 2,
      coinsWhole: Number.isInteger(base.coins),
      coinsPerHead: Math.abs(double.coins - base.coins * 2) <= 1,
      coinsInBand: base.coins >= 40 * low && base.coins <= 40 * high,
      stable: cost(1).coins === base.coins,
      yearShifts: [2, 3, 4, 5].some((year) => cost(year).coins !== base.coins),
      seedShifts: cost(1, 78).coins !== base.coins,
    }).toEqual({
      foodPerHead: true,
      woodPerHead: true,
      coinsWhole: true,
      coinsPerHead: true,
      coinsInBand: true,
      stable: true,
      yearShifts: true,
      seedShifts: true,
    })
  })
})
