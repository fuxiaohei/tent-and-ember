import { describe, expect, it } from 'vitest'
import {
  DAY_GAME_SECONDS,
  PLANTING_DENSE_GAME_DAYS,
  PLANTING_SPARSE_GAME_DAYS,
  WOOD_PER_TREE,
} from '@src/game/core/balance'
import { tileKey } from '@src/game/core/hex/coords'
import { plantedTreesAt, plantingCoverOf } from '@src/game/core/hex/trees'
import {
  growableSecondsBetween,
  pickWeighted,
  plantingMatureSeconds,
  plantingWeightOf,
} from '@src/game/core/planting'

const DAY = DAY_GAME_SECONDS

describe('幼林的生长期', () => {
  it('幼林生长期：只算非冬季段，疏林 8 天、密林 12 天', () => {
    expect(growableSecondsBetween(0, 5 * DAY)).toBe(5 * DAY)
    expect(growableSecondsBetween(15 * DAY, 20 * DAY)).toBe(0)
    expect(growableSecondsBetween(13 * DAY, 17 * DAY)).toBe(2 * DAY)
    expect(growableSecondsBetween(13 * DAY, 21 * DAY)).toBe(3 * DAY)
    expect(growableSecondsBetween(10 * DAY, 10 * DAY)).toBe(0)
    expect(growableSecondsBetween(10 * DAY, 5 * DAY)).toBe(0)
    expect([plantingMatureSeconds('sparse'), plantingMatureSeconds('dense')]).toEqual([
      PLANTING_SPARSE_GAME_DAYS * DAY,
      PLANTING_DENSE_GAME_DAYS * DAY,
    ])
  })

})

describe('补种选格', () => {
  it('补种选格：权重为地形概率 ÷ 距离，轮盘按权重挑且处理首尾 / 空表 / 全 0', () => {
    expect([plantingWeightOf(1, 1), plantingWeightOf(1, 2), plantingWeightOf(0.7, 1)]).toEqual([
      1, 0.5, 0.7,
    ])
    expect([plantingWeightOf(1, 0), plantingWeightOf(-1, 2)]).toEqual([0, 0])
    const cells = ['a', 'b']
    const weightOf = (cell: string): number => (cell === 'a' ? 1 : 3)
    expect([0, 0.24, 0.26, 0.99].map((roll) => pickWeighted(cells, weightOf, roll))).toEqual([
      'a',
      'a',
      'b',
      'b',
    ])
    expect(pickWeighted([], () => 1, 0.5)).toBeNull()
    expect(pickWeighted(cells, () => 0, 0.5)).toBeNull()
  })

})

describe('补种的覆盖与树', () => {
  it('补种覆盖与树：森林分密 / 疏、草地只疏林，同格同覆盖树形确定且量在区间内', () => {
    const around = Array.from({ length: 20 }, (_, index) => ({ col: index, row: 0 }))
    const forest = new Set(around.map((coord) => plantingCoverOf(coord, 'forest', 7)))
    expect(forest).toEqual(new Set(['dense', 'sparse']))
    expect(plantingCoverOf({ col: 0, row: 0 }, 'grass', 7)).toBe('sparse')
    expect(plantingCoverOf({ col: 0, row: 0 }, 'meadow', 7)).toBe('sparse')
    expect(plantingCoverOf({ col: 0, row: 0 }, 'rocky', 7)).toBeUndefined()
    expect(plantingCoverOf({ col: 0, row: 0 }, 'lake', 7)).toBeUndefined()
    const coord = { col: 3, row: 4 }
    const first = plantedTreesAt(coord, 'sparse', 11)
    expect(plantedTreesAt(coord, 'sparse', 11)).toEqual(first)
    expect(plantedTreesAt({ col: 4, row: 4 }, 'sparse', 11)).not.toEqual(first)
    expect(first.every((tree) => tileKey(tree) === tileKey(coord))).toBe(true)
    expect(first.length).toBeGreaterThanOrEqual(2)
    expect(first.length).toBeLessThanOrEqual(3)
    expect(
      first.every((tree) => tree.wood >= WOOD_PER_TREE[0] && tree.wood <= WOOD_PER_TREE[1]),
    ).toBe(true)
    const dense = plantedTreesAt(coord, 'dense', 11)
    expect(dense.length).toBeGreaterThanOrEqual(3)
    expect(dense.length).toBeLessThanOrEqual(5)
  })

})
