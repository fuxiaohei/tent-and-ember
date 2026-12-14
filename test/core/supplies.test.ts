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
  homeSupplyTotal,
  scheduleHomeCartTrip,
  supplyBonusOf,
  withinDeliveryRadius,
  type HomeSupply,
} from '@src/game/core/supplies'

const HOME: TileCoord = { col: 4, row: 5 }
const WAREHOUSE: TileCoord = { col: 1, row: 1 }

const rack = (plank: number, brick: number, tools: number): HomeSupply => ({
  coord: HOME,
  plank,
  brick,
  tools,
})

describe('住址工具架', () => {
  it('空架 1.00，一种 +5%、两种 +10%、三种 +15%；同种多件只算一种', () => {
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
  })

  it('每日损耗 2 件且确定性固定：3 件损 2 件剩 1 件，2 件 / 1 件全损，空架不变', () => {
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
  })

  it('补货：优先补缺少的种类、容量 3 封顶、仓库没有的跳过、只扣现有量', () => {
    const fresh = fillHomeSupply(emptyHomeSupply(HOME), { plank: 5, brick: 5, tools: 5 })
    expect(fresh).toEqual({
      supply: { coord: HOME, plank: 1, brick: 1, tools: 1 },
      taken: { plank: 1, brick: 1, tools: 1 },
    })

    const onlyPlank = fillHomeSupply(emptyHomeSupply(HOME), { plank: 5, brick: 0, tools: 0 })
    expect(onlyPlank).toEqual({
      supply: { coord: HOME, plank: 3, brick: 0, tools: 0 },
      taken: { plank: 3, brick: 0, tools: 0 },
    })

    const partial = fillHomeSupply(rack(1, 0, 0), { plank: 2, brick: 0, tools: 1 })
    expect({
      supply: partial.supply,
      taken: partial.taken,
      total: homeSupplyTotal(partial.supply),
    }).toEqual({
      supply: { coord: HOME, plank: 2, brick: 0, tools: 1 },
      taken: { plank: 1, brick: 0, tools: 1 },
      total: HOME_SUPPLY_CAPACITY,
    })

    const full = rack(1, 1, 1)
    const untouched = fillHomeSupply(full, { plank: 9, brick: 9, tools: 9 })
    expect(untouched).toEqual({
      supply: full,
      taken: { plank: 0, brick: 0, tools: 0 },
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
  it('时刻表：逐站行进 + 每站停 30 分钟 + 回仓；进度在停靠时 waiting', () => {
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
  })

  it('时刻表可传入按路面计时算好的逐段与回程秒数', () => {
    const stop: TileCoord = { col: 2, row: 1 }
    const trip = scheduleHomeCartTrip(
      WAREHOUSE,
      [{ coord: stop, edges: 2, travelSeconds: 300 }],
      4,
      1000,
      500,
    )
    expect({
      arriveAt: trip.stops[0]!.arriveAt,
      leaveAt: trip.stops[0]!.leaveAt,
      backAt: trip.backAt,
    }).toEqual({
      arriveAt: 1300,
      leaveAt: 1300 + WAREHOUSE_DELIVERY_STOP_GAME_SECONDS,
      backAt: 1300 + WAREHOUSE_DELIVERY_STOP_GAME_SECONDS + 500,
    })
  })

})
