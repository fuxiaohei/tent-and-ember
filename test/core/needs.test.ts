/**
 * 吃饭烧柴：按人按天扣粮柴、缺了记到人、冬天柴翻倍、置换稳定、缺则变慢。
 */
import { describe, expect, it } from 'vitest'
import {
  SNOW_WORK_RATE,
  VILLAGER_FUEL_WOOD,
  VILLAGER_MEAL_FISH,
  WINTER_FUEL_MULTIPLIER,
  WORK_RATE_PER_MISS,
} from '@src/game/core/balance'
import {
  needsOrderOf,
  needsRateOf,
  settleNeeds,
  workRateOf,
  type NeedsMiss,
} from '@src/game/core/needs'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'

const ids = [0, 1, 2, 3]
const stockOf = (fish: number, wood: number): ResourceStock => ({ ...EMPTY_RESOURCES, fish, wood })
const miss = (unfed: number, cold: number): NeedsMiss => ({ villagerId: 0, unfed, cold })

describe('一天的结算', () => {
  it('按人头扣：每人一份鱼一份木、冬天柴翻倍，够吃人人不缺', () => {
    const plain = settleNeeds(stockOf(100, 100), ids, false, 0, 7)
    const winter = settleNeeds(stockOf(100, 100), ids, true, 0, 7)
    expect({
      fish: plain.stock.fish,
      wood: plain.stock.wood,
      winterWood: winter.stock.wood,
      misses: plain.misses,
    }).toEqual({
      fish: 100 - ids.length * VILLAGER_MEAL_FISH,
      wood: 100 - ids.length * VILLAGER_FUEL_WOOD,
      winterWood: 100 - ids.length * VILLAGER_FUEL_WOOD * WINTER_FUEL_MULTIPLIER,
      misses: ids.map((villagerId) => ({ villagerId, unfed: 0, cold: 0 })),
    })
  })

  it('断粮断柴记到人：库存只减到 0，按当天顺序逐个记，半份算半缺', () => {
    const order = needsOrderOf(7, 3, ids)
    // 10 条鱼：排头的吃满 8，第二个吃 2 半缺，再往后全缺；木一点不剩全挨冻
    const settled = settleNeeds(stockOf(10, 0), ids, false, 3, 7)
    expect({
      stock: { fish: settled.stock.fish, wood: settled.stock.wood },
      unfed: settled.misses.map((item) => item.unfed).sort((a, b) => a - b),
      firstUnfed: settled.misses.find((item) => item.villagerId === order[0])!.unfed,
      secondUnfed: settled.misses.find((item) => item.villagerId === order[1])!.unfed,
      cold: settled.misses.map((item) => item.cold),
    }).toEqual({
      stock: { fish: 0, wood: 0 },
      unfed: [0, 0.75, 1, 1],
      firstUnfed: 0,
      secondUnfed: 0.75,
      cold: [1, 1, 1, 1],
    })
  })

  it('吃 / 烧顺序同局同天同结果，是全员的一个排列', () => {
    const first = needsOrderOf(7, 3, ids)
    expect({
      same: first,
      permutation: [...first].sort((a, b) => a - b),
    }).toEqual({ same: needsOrderOf(7, 3, ids), permutation: ids })
  })
})

describe('缺则变慢', () => {
  it('全齐 1、缺一条打一截、两条全缺最慢，半份算半截；雪天再 ×0.7', () => {
    expect({
      full: needsRateOf(miss(0, 0)),
      unfed: needsRateOf(miss(1, 0)),
      both: needsRateOf(miss(1, 1)),
      half: needsRateOf(miss(0.5, 0)),
      snow: workRateOf(miss(1, 1), 'snow'),
      rain: workRateOf(miss(0, 0), 'rain'),
    }).toEqual({
      full: 1,
      unfed: 1 - WORK_RATE_PER_MISS,
      both: 1 - WORK_RATE_PER_MISS - WORK_RATE_PER_MISS,
      half: 1 - WORK_RATE_PER_MISS * 0.5,
      snow: (1 - WORK_RATE_PER_MISS - WORK_RATE_PER_MISS) * SNOW_WORK_RATE,
      rain: 1,
    })
  })
})
