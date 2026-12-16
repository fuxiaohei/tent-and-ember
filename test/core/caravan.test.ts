import { describe, expect, it } from 'vitest'
import {
  caravanEndAt,
  caravanRestTileOf,
  caravanSpotOf,
  caravanStartAt,
  caravanVisitAt,
  type CaravanTrip,
} from '@src/game/core/caravan'
import { gameSecondsOf } from '@src/game/core/gameTime'
import { CARAVAN_TILE_GAME_SECONDS } from '@src/game/core/balance'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

const FLAT: TileInfo = { inside: true, terrain: 'flat' }
const LAKE: TileInfo = { inside: true, terrain: 'lake' }

/** 一摞格子的小岛：只登记的格子在地块内，别的都算图外 */
function mapOf(
  entries: readonly (readonly [TileCoord, TileInfo])[],
): { tiles: TileMap; cells: readonly TileCoord[] } {
  const cells = new Map(entries.map(([coord, info]) => [`${coord.col},${coord.row}`, info]))
  const tiles: TileMap = {
    get: (coord) => cells.get(`${coord.col},${coord.row}`),
    withoutElement: () => tiles,
    withElement: () => tiles,
  }
  return { tiles, cells: entries.map(([coord]) => coord) }
}

/** 市场在 (0,0)，周围一圈平地 */
function marketMap(): { tiles: TileMap; cells: readonly TileCoord[] } {
  const entries: (readonly [TileCoord, TileInfo])[] = [[{ col: 0, row: 0 }, FLAT]]
  for (let row = -2; row <= 2; row++) {
    for (let col = -2; col <= 2; col++) {
      if (col === 0 && row === 0) continue
      entries.push([{ col, row }, FLAT])
    }
  }
  return mapOf(entries)
}

const MARKET: TileCoord = { col: 0, row: 0 }

/** 一趟行程：路线 3 格（走 2 格 = 2 × 1350 游戏秒） */
function tripOf(overrides: Partial<CaravanTrip> = {}): CaravanTrip {
  return {
    year: 1,
    startAt: gameSecondsOf(1, 'spring', 2, 10),
    target: { col: 2, row: 0 },
    route: [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }],
    ...overrides,
  }
}

const stageOf = (seconds: number, trip: CaravanTrip) => caravanVisitAt(seconds, trip)

describe('商队年度行程', () => {
  it('商队行程：按年度时刻出场 / 扎营 / 收摊 / 回程 / 消失，18:00 仍在路上则走到再扎营，次年再来', () => {
    {
      const trip = tripOf()
      const startAt = trip.startAt
      const walk = 2 * CARAVAN_TILE_GAME_SECONDS
      const campAt = gameSecondsOf(1, 'spring', 2, 18)
      const departAt = gameSecondsOf(1, 'autumn', 4, 16)
      expect({
        before: stageOf(startAt - 1, trip),
        onRoad: stageOf(startAt + walk / 2, trip),
        arrived: stageOf(startAt + walk, trip),
        rested: stageOf(campAt - 1, trip),
        camped: stageOf(campAt, trip),
        packing: stageOf(departAt, trip),
        goingBack: stageOf(departAt + walk / 2, trip),
        gone: stageOf(caravanEndAt(trip), trip),
      }).toEqual({
        before: null,
        onRoad: { stage: 'walking', progress: 0.5 },
        arrived: { stage: 'resting', progress: 1 },
        rested: { stage: 'resting', progress: 1 },
        camped: { stage: 'camped', progress: 1 },
        packing: { stage: 'returning', progress: 1 },
        goingBack: { stage: 'returning', progress: 0.5 },
        gone: null,
      })
      // 次年还是春 D2 10:00 出场
      expect(caravanStartAt(2, gameSecondsOf(1, 'spring', 1, 8))).toBe(
        gameSecondsOf(2, 'spring', 2, 10),
      )
    }
    {
      // 30 格的路要走 11 个多小时，18:00 肯定还在路上
      const long = Array.from({ length: 31 }, (_, index) => ({ col: index, row: 0 }))
      const trip = tripOf({ route: long, target: long[30]! })
      const campAt = gameSecondsOf(1, 'spring', 2, 18)
      expect({
        atDusk: stageOf(campAt + 1, trip),
        arrivedAtNight: stageOf(trip.startAt + 30 * CARAVAN_TILE_GAME_SECONDS + 1, trip),
      }).toEqual({
        atDusk: { stage: 'walking', progress: expect.closeTo((8 * 3600 + 1) / (30 * 1350), 5) },
        arrivedAtNight: { stage: 'camped', progress: 1 },
      })
    }
  })

  it('补场：春 / 夏落成的市场次日 10:00 来一场，次日入秋不补，秋 / 冬落成今年不来', () => {
    const regular = gameSecondsOf(1, 'spring', 2, 10)
    expect({
      // 春 D2 前落成：常规场
      beforeAnchor: caravanStartAt(1, gameSecondsOf(1, 'spring', 1, 8)),
      // 春 / 夏落成但晚于出场：落成次日 10:00（春天最后一天落成的，次日入夏照补）
      springLate: caravanStartAt(1, gameSecondsOf(1, 'spring', 2, 11)),
      springLastDay: caravanStartAt(1, gameSecondsOf(1, 'spring', 5, 8)),
      summer: caravanStartAt(1, gameSecondsOf(1, 'summer', 3, 15)),
      // 夏天最后一天落成的，次日 10:00 已入秋：商队不秋天进场，今年不补
      summerLastDay: caravanStartAt(1, gameSecondsOf(1, 'summer', 5, 15)),
      // 秋 / 冬落成：今年没有场
      autumn: caravanStartAt(1, gameSecondsOf(1, 'autumn', 2, 9)),
      winter: caravanStartAt(1, gameSecondsOf(1, 'winter', 4, 20)),
      // 市场还没建的年份
      beforeMarket: caravanStartAt(1, gameSecondsOf(2, 'summer', 1, 8)),
    }).toEqual({
      beforeAnchor: regular,
      springLate: gameSecondsOf(1, 'spring', 3, 10),
      springLastDay: gameSecondsOf(1, 'summer', 1, 10),
      summer: gameSecondsOf(1, 'summer', 4, 10),
      summerLastDay: null,
      autumn: null,
      winter: null,
      beforeMarket: null,
    })
    // 今年不补的只是今年不来，下一年照常
    expect({
      autumnNext: caravanStartAt(2, gameSecondsOf(1, 'autumn', 2, 9)),
      summerLastNext: caravanStartAt(2, gameSecondsOf(1, 'summer', 5, 15)),
    }).toEqual({
      autumnNext: gameSecondsOf(2, 'spring', 2, 10),
      summerLastNext: gameSecondsOf(2, 'spring', 2, 10),
    })
  })

  it('商队落脚格：六邻优先走得过未占的格，田 / 水 / 工地 / 附属格 / 旗标不落，同一年定死', () => {
    {
      const { tiles } = marketMap()
      const seen = new Set<string>()
      let first = ''
      for (let year = 1; year <= 8; year++) {
        const spot = caravanRestTileOf(MARKET, tiles, 4242, year)!
        const key = `${spot.col},${spot.row}`
        seen.add(key)
        if (year === 1) first = key
        // 挑出来的一定是市场六邻
        expect(Math.max(Math.abs(spot.col), Math.abs(spot.row))).toBe(1)
        // 同一年再问一遍同一格
        expect(caravanRestTileOf(MARKET, tiles, 4242, year)).toEqual(spot)
      }
      expect({ firstYearPinned: first, distinct: seen.size > 1 }).toEqual({
        firstYearPinned: first,
        distinct: true,
      })
    }
    {
      const { tiles } = marketMap()
      // (1,0) 是田：永远挑不到它
      for (let year = 1; year <= 8; year++) {
        const spot = caravanRestTileOf(MARKET, tiles, 4242, year, [{ col: 1, row: 0 }])!
        expect(spot).not.toEqual({ col: 1, row: 0 })
      }
      // 六邻全淹：退二环
      const flooded = mapOf([
        [{ col: 0, row: 0 }, FLAT],
        [{ col: 1, row: 0 }, LAKE],
        [{ col: -1, row: 0 }, LAKE],
        [{ col: 0, row: 1 }, LAKE],
        [{ col: 0, row: -1 }, LAKE],
        [{ col: 1, row: -1 }, LAKE],
        [{ col: -1, row: 1 }, LAKE],
        [{ col: 2, row: 0 }, FLAT],
        [{ col: -2, row: 0 }, FLAT],
        [{ col: 0, row: 2 }, FLAT],
        [{ col: 0, row: -2 }, FLAT],
      ])
      const spot = caravanRestTileOf(MARKET, flooded.tiles, 4242, 1)!
      expect(Math.max(Math.abs(spot.col), Math.abs(spot.row))).toBe(2)
    }
    {
      const flooded = mapOf([
        [{ col: 0, row: 0 }, FLAT],
        [{ col: 1, row: 0 }, LAKE],
        [{ col: -1, row: 0 }, LAKE],
        [{ col: 0, row: 1 }, LAKE],
        [{ col: 0, row: -1 }, LAKE],
        [{ col: 1, row: -1 }, LAKE],
        [{ col: -1, row: 1 }, LAKE],
        [{ col: 2, row: 0 }, FLAT],
        [{ col: -2, row: 0 }, FLAT],
      ])
      // 二环两个候选是同座工地的两格：都跳过
      expect(
        caravanRestTileOf(MARKET, flooded.tiles, 4242, 1, [], [
          { coord: { col: 2, row: 0 }, annexes: [{ col: -2, row: 0 }] },
        ]),
      ).toBeNull()
      // 二环只有两格，都被旗标 / 田占着：没有落脚格
      expect(
        caravanRestTileOf(MARKET, flooded.tiles, 4242, 1, [
          { col: 2, row: 0 },
          { col: -2, row: 0 },
        ]),
      ).toBeNull()
    }
  })

  it('位置插值：沿格心连线走，回程反着走', () => {
    const route = [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]
    expect({
      head: caravanSpotOf(route, 0, false),
      mid: caravanSpotOf(route, 0.5, false),
      tail: caravanSpotOf(route, 1, false),
      back: caravanSpotOf(route, 1, true),
    }).toEqual({
      // 三格一条直线（row 0）：中点落在 (1,0) 的格心，去程朝 +x、回程朝 -x
      head: expect.objectContaining({ x: 0, z: 0 }),
      mid: expect.objectContaining({ x: expect.closeTo(Math.sqrt(3), 5), z: 0, yaw: expect.closeTo(Math.PI / 2, 5) }),
      tail: expect.objectContaining({ z: 0 }),
      back: expect.objectContaining({ yaw: expect.closeTo(-Math.PI / 2, 5) }),
    })
  })
})
