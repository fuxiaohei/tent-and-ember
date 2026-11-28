import { describe, expect, it } from 'vitest'
import { LUMBER_CAPACITY } from '@src/game/core/balance'
import { sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import {
  gatherPointsBetween,
  gatherRateAt,
  gatherWood,
  isHarvestFull,
  nextHarvestTile,
  type LumberHarvest,
} from '@src/game/core/hex/harvest'
import type { MapProps } from '@src/game/core/hex/props'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

const FOREST: TileInfo = { inside: true, terrain: 'forest', element: 'dense-forest' }
const FOREST_CLEARED: TileInfo = { inside: true, terrain: 'forest' }
const FLAT: TileInfo = { inside: true, terrain: 'flat' }

/** 一张小图：`cells` 里的格是密林，其余平地；采完的格用 `withoutElement` 变回平地 */
function forestMap(cells: readonly TileCoord[]): TileMap {
  const forest = new Set(cells.map(tileKey))
  const make = (cleared: ReadonlySet<string>): TileMap => {
    const map: TileMap = {
      get: (coord) => {
        if (Math.abs(coord.col) > 20 || Math.abs(coord.row) > 20) return undefined
        if (forest.has(tileKey(coord))) {
          return cleared.has(tileKey(coord)) ? FOREST_CLEARED : FOREST
        }
        return FLAT
      },
      withoutElement: (coord) => {
        if (!forest.has(tileKey(coord)) || cleared.has(tileKey(coord))) return map
        const next = new Set(cleared)
        next.add(tileKey(coord))
        return make(next)
      },
    }
    return map
  }
  return make(new Set())
}

/** 只造采集用得到的字段：位置与木头量 */
function propsOf(entries: readonly { readonly coord: TileCoord; readonly wood: number }[]): MapProps {
  return {
    trees: entries.map(({ coord, wood }) => ({ ...coord, wood })) as unknown as MapProps['trees'],
    rocks: [],
  }
}

function harvestOf(over: Partial<LumberHarvest> = {}): LumberHarvest {
  return {
    camp: { col: 0, row: 0 },
    target: null,
    targetWood: 0,
    taken: 0,
    stored: 0,
    lastAt: 0,
    ...over,
  }
}

const AT: TileCoord = { col: 1, row: 0 }
const NEXT: TileCoord = { col: 2, row: 0 }

describe('伐木场采集', () => {
  it('速率按游戏钟点分档：08:00~18:00 每小时 1 点，其余每 2 小时 1 点', () => {
    expect(gatherRateAt(7.9)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(8)).toBeCloseTo(1 / 3600)
    expect(gatherRateAt(17.9)).toBeCloseTo(1 / 3600)
    expect(gatherRateAt(18)).toBeCloseTo(1 / 7200)
    expect(gatherRateAt(0)).toBeCloseTo(1 / 7200)
    // 一整天：白天 10 点 + 夜里 14 / 2 = 7 点
    expect(gatherPointsBetween(0, 24 * 3600)).toBeCloseTo(17)
    // 跨 18:00：17:00 → 19:00 是 1 点 + 0.5 点
    expect(gatherPointsBetween(17 * 3600, 19 * 3600)).toBeCloseTo(1.5)
    expect(gatherPointsBetween(100, 100)).toBe(0)
    expect(gatherPointsBetween(200, 100)).toBe(0)
  })

  it('挑最近的一格林地；同距离按 row、再按 col；范围外与采完的不算', () => {
    const tiles = forestMap([
      { col: 1, row: 0 },
      { col: -1, row: 0 },
      { col: 0, row: 1 },
      { col: 5, row: 0 },
    ])
    // 三格都是距离 1：row 先，再 col
    expect(nextHarvestTile({ col: 0, row: 0 }, tiles, 4)).toEqual({ col: -1, row: 0 })
    expect(nextHarvestTile({ col: 0, row: 0 }, tiles, 4)).toEqual({ col: -1, row: 0 })

    const cleared = tiles.withoutElement({ col: -1, row: 0 })
    expect(nextHarvestTile({ col: 0, row: 0 }, cleared, 4)).toEqual({ col: 1, row: 0 })
    expect(nextHarvestTile({ col: 0, row: 0 }, forestMap([]), 4)).toBeNull()
    // 半径 0 只看自己那一格，自己是平地
    expect(nextHarvestTile({ col: 0, row: 0 }, tiles, 0)).toBeNull()
  })

  it('按游戏小时累加，余数留到下一轮；没变化时交回原来的格子表与树', () => {
    const tiles = forestMap([AT])
    const props = propsOf([{ coord: AT, wood: 10 }])
    const first = gatherWood(harvestOf({ lastAt: 8 * 3600 }), tiles, props, 8 * 3600 + 1800, 4)
    expect(first.harvest.target).toEqual(AT)
    expect(first.harvest.targetWood).toBe(10)
    expect(first.harvest.stored).toBeCloseTo(0.5)
    expect(first.tiles).toBe(tiles)
    expect(first.props).toBe(props)

    const second = gatherWood(first.harvest, first.tiles, first.props, 9 * 3600, 4)
    expect(second.harvest.stored).toBeCloseTo(1)
    expect(second.harvest.taken).toBeCloseTo(1)
    // 夜里两小时 = 1 点
    const night = gatherWood(harvestOf({ lastAt: 18 * 3600 }), tiles, props, 20 * 3600, 4)
    expect(night.harvest.stored).toBeCloseTo(1)
  })

  it('采满一格：格子掉元素、树消失，立刻挑下一格并从 0 开始', () => {
    const tiles = forestMap([AT, NEXT])
    const props = propsOf([
      { coord: AT, wood: 1 },
      { coord: NEXT, wood: 8 },
    ])
    const step = gatherWood(harvestOf({ lastAt: 8 * 3600 }), tiles, props, 9 * 3600, 4)
    expect(step.harvest.stored).toBeCloseTo(1)
    expect(step.harvest.target).toEqual(NEXT)
    expect(step.harvest.targetWood).toBe(8)
    expect(step.harvest.taken).toBe(0)
    expect(step.tiles.get(AT)).toEqual({ inside: true, terrain: 'forest' })
    expect(step.props.trees.some((tree) => sameCoord(tree, AT))).toBe(false)
    expect(step.props.trees.some((tree) => sameCoord(tree, NEXT))).toBe(true)
  })

  it('满仓后停采：目标与进度留着，lastAt 照常往前推', () => {
    const tiles = forestMap([AT])
    const props = propsOf([{ coord: AT, wood: 10 }])
    const full = harvestOf({
      target: AT,
      targetWood: 10,
      taken: 1,
      stored: LUMBER_CAPACITY,
    })
    const step = gatherWood(full, tiles, props, 50 * 3600, 4)
    expect(step.harvest.stored).toBe(LUMBER_CAPACITY)
    expect(step.harvest.taken).toBe(1)
    expect(step.harvest.target).toEqual(AT)
    expect(step.harvest.lastAt).toBe(50 * 3600)
    expect(isHarvestFull(step.harvest)).toBe(true)

    // 离满仓只差 0.5 点：这一轮只加到 400，多的不补
    const near = harvestOf({ target: AT, targetWood: 10, taken: 0, stored: LUMBER_CAPACITY - 0.5 })
    const capped = gatherWood(near, tiles, props, 9 * 3600, 4)
    expect(capped.harvest.stored).toBe(LUMBER_CAPACITY)
    expect(capped.harvest.taken).toBeCloseTo(0.5)
  })

  it('目标被别处先采掉：丢掉旧进度，重挑最近的一格', () => {
    const tiles = forestMap([NEXT])
    const props = propsOf([{ coord: NEXT, wood: 8 }])
    const stale = harvestOf({ target: AT, targetWood: 10, taken: 5 })
    const step = gatherWood(stale, tiles, props, 0, 4)
    expect(step.harvest.target).toEqual(NEXT)
    expect(step.harvest.targetWood).toBe(8)
    expect(step.harvest.taken).toBe(0)
  })

  it('一格只归一座场子：别座占着的格子不进候选，换格也不会采两遍', () => {
    const tiles = forestMap([AT, NEXT])
    const props = propsOf([
      { coord: AT, wood: 10 },
      { coord: NEXT, wood: 8 },
    ])
    expect(nextHarvestTile({ col: 0, row: 0 }, tiles, 4, new Set([tileKey(AT)]))).toEqual(NEXT)

    const claimed = new Set<string>()
    const first = gatherWood(harvestOf({ lastAt: 8 * 3600 }), tiles, props, 9 * 3600, 4, claimed)
    expect(first.harvest.target).toEqual(AT)
    claimed.add(tileKey(AT))
    // 第二座场子在这一帧挑不到 AT，去下一格
    const second = gatherWood(
      harvestOf({ lastAt: 8 * 3600 }),
      first.tiles,
      first.props,
      9 * 3600,
      4,
      claimed,
    )
    expect(second.harvest.target).toEqual(NEXT)
    // 目标被别座占住：当它没了，丢掉进度重挑
    const stale = gatherWood(
      harvestOf({ target: AT, targetWood: 1, taken: 0.5, lastAt: 9 * 3600 }),
      second.tiles,
      second.props,
      10 * 3600,
      4,
      claimed,
    )
    expect(stale.harvest.target).toEqual(NEXT)
    expect(stale.harvest.taken).toBeCloseTo(1)
    expect(stale.tiles.get(AT)?.element).toBe('dense-forest')
  })

  it('同一时刻重复结算：状态原样交回同一份，暂停时不刷快照', () => {
    const tiles = forestMap([AT])
    const props = propsOf([{ coord: AT, wood: 10 }])
    const first = gatherWood(harvestOf({ lastAt: 8 * 3600 }), tiles, props, 9 * 3600, 4)
    const again = gatherWood(first.harvest, first.tiles, first.props, 9 * 3600, 4)
    expect(again.harvest).toBe(first.harvest)
    expect(again.tiles).toBe(first.tiles)
    expect(again.props).toBe(first.props)
  })
})
