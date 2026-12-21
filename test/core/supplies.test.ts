import { describe, expect, it } from 'vitest'
import {
  HOME_SUPPLY_CAPACITY,
  WAREHOUSE_DELIVERY_STOP_GAME_SECONDS,
} from '@src/game/core/balance'
import { cartTravelSeconds } from '@src/game/core/hex/delivery'
import type { TileCoord } from '@src/game/core/hex/coords'
import {
  decayHomeSupply,
  emptyHomeSupply,
  fillHomeSupply,
  homeCartProgressAt,
  homeSupplyBonusOf,
  homeSupplyKinds,
  homeSupplyTotal,
  luxuryMoodOf,
  scheduleHomeCartTrip,
  supplyBonusOf,
  withinDeliveryRadius,
  type HomeSupply,
} from '@src/game/core/supplies'

const HOME: TileCoord = { col: 4, row: 5 }
const WAREHOUSE: TileCoord = { col: 1, row: 1 }

const rack = (plank: number, brick: number, tools: number, cloth = 0): HomeSupply => ({
  coord: HOME,
  plank,
  brick,
  tools,
  cloth,
})

describe('住址工具架', () => {
  it('住址工具架：加成按种类 1.00~1.15、每日固定损 2 件，补货优先缺类容量 3 只扣现有', () => {
    expect({
      empty: supplyBonusOf(undefined),
      zero: supplyBonusOf(emptyHomeSupply(HOME)),
      one: supplyBonusOf(rack(2, 0, 0)),
      two: supplyBonusOf(rack(1, 1, 0)),
      three: supplyBonusOf(rack(1, 1, 1)),
      dup: supplyBonusOf(rack(0, 0, 3)),
      lookup: homeSupplyBonusOf([rack(1, 0, 1)], HOME),
      missing: homeSupplyBonusOf([], HOME),
    }).toEqual({
      empty: 1,
      zero: 1,
      one: 1.05,
      two: 1.1,
      three: 1.15,
      dup: 1.05,
      lookup: 1.1,
      missing: 1,
    })
    const start = rack(1, 1, 1)
    const first = decayHomeSupply(start, 77, 3)
    const again = decayHomeSupply(start, 77, 3)
    expect({ first, same: again }).toEqual({ first, same: first })
    expect(homeSupplyTotal(first)).toBe(1)

    for (const seed of [1, 2, 3, 4, 5, 77]) {
      expect(homeSupplyTotal(decayHomeSupply(rack(1, 1, 0), seed, 3))).toBe(0)
      expect(homeSupplyTotal(decayHomeSupply(rack(0, 0, 1), seed, 3))).toBe(0)
    }
    const empty = emptyHomeSupply(HOME)
    expect(decayHomeSupply(empty, 77, 3)).toBe(empty)
    const fresh = fillHomeSupply(emptyHomeSupply(HOME), { plank: 5, brick: 5, tools: 5, cloth: 0 })
    expect(fresh).toEqual({
      supply: { coord: HOME, plank: 1, brick: 1, tools: 1, cloth: 0 },
      taken: { plank: 1, brick: 1, tools: 1, cloth: 0 },
    })

    const onlyPlank = fillHomeSupply(emptyHomeSupply(HOME), { plank: 5, brick: 0, tools: 0, cloth: 0 })
    expect(onlyPlank).toEqual({
      supply: { coord: HOME, plank: 3, brick: 0, tools: 0, cloth: 0 },
      taken: { plank: 3, brick: 0, tools: 0, cloth: 0 },
    })

    const partial = fillHomeSupply(rack(1, 0, 0), { plank: 2, brick: 0, tools: 1, cloth: 0 })
    expect({
      supply: partial.supply,
      taken: partial.taken,
      total: homeSupplyTotal(partial.supply),
    }).toEqual({
      supply: { coord: HOME, plank: 2, brick: 0, tools: 1, cloth: 0 },
      taken: { plank: 1, brick: 0, tools: 1, cloth: 0 },
      total: HOME_SUPPLY_CAPACITY,
    })

    const full = rack(1, 1, 1)
    const untouched = fillHomeSupply(full, { plank: 9, brick: 9, tools: 9, cloth: 0 })
    expect(untouched).toEqual({
      supply: full,
      taken: { plank: 0, brick: 0, tools: 0, cloth: 0 },
    })
  })

  it('享受料：cloth 只动心情不动效率；有布 +10 / 冬无布 −10 / 非冬无布 0；cloth 上限 3 与工具分开', () => {
    expect({
      bonusWithCloth: supplyBonusOf(rack(1, 1, 1, 3)),
      kindsWithCloth: homeSupplyKinds(rack(1, 1, 1, 3)),
      toolTotalExcludesCloth: homeSupplyTotal(rack(1, 1, 1, 3)),
      clothPresent: luxuryMoodOf(rack(0, 0, 0, 1), false),
      clothPresentWinter: luxuryMoodOf(rack(0, 0, 0, 1), true),
      winterMiss: luxuryMoodOf(rack(0, 0, 0, 0), true),
      plainMiss: luxuryMoodOf(rack(0, 0, 0, 0), false),
      noHome: luxuryMoodOf(undefined, true),
      clothCap: fillHomeSupply(rack(0, 0, 0, 0), { plank: 0, brick: 0, tools: 0, cloth: 9 }).supply.cloth,
    }).toEqual({
      bonusWithCloth: 1.15,
      kindsWithCloth: 3,
      toolTotalExcludesCloth: 3,
      clothPresent: 10,
      clothPresentWinter: 10,
      winterMiss: -10,
      plainMiss: 0,
      noHome: 0,
      clothCap: 3,
    })
  })

})

describe('仓库送货范围', () => {
  it('六邻距离 48 格在内、49 格在外', () => {
    const origin: TileCoord = { col: 0, row: 0 }
    expect({
      same: withinDeliveryRadius(origin, origin),
      at48: withinDeliveryRadius(origin, { col: 28, row: 39 }),
      at49: withinDeliveryRadius(origin, { col: 29, row: 39 }),
    }).toEqual({ same: true, at48: true, at49: false })
  })
})

describe('仓库送货小车', () => {
  it('时刻表：逐站行进 + 每站停 30 分钟 + 回仓，可传入路面计时；进度在停靠时 waiting', () => {
    const stopA: TileCoord = { col: 2, row: 1 }
    const stopB: TileCoord = { col: 3, row: 2 }
    const departAt = 10_000
    const trip = scheduleHomeCartTrip(
      WAREHOUSE,
      [
        { coord: stopA, edges: 2 },
        { coord: stopB, edges: 3 },
      ],
      4,
      departAt,
    )
    const travelA = cartTravelSeconds(2)
    const travelB = cartTravelSeconds(3)
    const travelBack = cartTravelSeconds(4)
    expect(trip.stops).toEqual([
      {
        coord: stopA,
        arriveAt: departAt + travelA,
        leaveAt: departAt + travelA + WAREHOUSE_DELIVERY_STOP_GAME_SECONDS,
      },
      {
        coord: stopB,
        arriveAt: departAt + travelA + WAREHOUSE_DELIVERY_STOP_GAME_SECONDS + travelB,
        leaveAt:
          departAt +
          travelA +
          WAREHOUSE_DELIVERY_STOP_GAME_SECONDS +
          travelB +
          WAREHOUSE_DELIVERY_STOP_GAME_SECONDS,
      },
    ])
    expect(trip.backAt).toBe(
      departAt + travelA + travelB + 2 * WAREHOUSE_DELIVERY_STOP_GAME_SECONDS + travelBack,
    )

    expect(homeCartProgressAt(trip, departAt - 1)).toBeNull()
    expect(homeCartProgressAt(trip, trip.backAt)).toBeNull()
    expect(homeCartProgressAt(trip, departAt)).toEqual({
      from: WAREHOUSE,
      to: stopA,
      phase: 0,
      waiting: false,
    })
    const midTravel = departAt + travelA / 2
    expect(homeCartProgressAt(trip, midTravel)).toEqual({
      from: WAREHOUSE,
      to: stopA,
      phase: 0.5,
      waiting: false,
    })
    const waiting = trip.stops[0]!.arriveAt + 1
    expect(homeCartProgressAt(trip, waiting)).toEqual({
      from: stopA,
      to: stopA,
      phase: 1,
      waiting: true,
    })
    const back = trip.stops[1]!.leaveAt + travelBack / 2
    expect(homeCartProgressAt(trip, back)).toEqual({
      from: stopB,
      to: WAREHOUSE,
      phase: 0.5,
      waiting: false,
    })

    const explicit = scheduleHomeCartTrip(
      WAREHOUSE,
      [{ coord: stopA, edges: 2, travelSeconds: 300 }],
      4,
      1000,
      500,
    )
    expect({
      arriveAt: explicit.stops[0]!.arriveAt,
      leaveAt: explicit.stops[0]!.leaveAt,
      backAt: explicit.backAt,
    }).toEqual({
      arriveAt: 1300,
      leaveAt: 1300 + WAREHOUSE_DELIVERY_STOP_GAME_SECONDS,
      backAt: 1300 + WAREHOUSE_DELIVERY_STOP_GAME_SECONDS + 500,
    })
  })
})
