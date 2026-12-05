import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS, PLANTING_DENSE_GAME_DAYS, PLANTING_SPARSE_GAME_DAYS } from '@src/game/core/balance'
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
  it('整段春天全算、整段冬天不算、跨四季只算非冬天那几段', () => {
    expect(growableSecondsBetween(0, 5 * DAY)).toBe(5 * DAY)
    expect(growableSecondsBetween(15 * DAY, 20 * DAY)).toBe(0)
    expect(growableSecondsBetween(13 * DAY, 17 * DAY)).toBe(2 * DAY)
    expect(growableSecondsBetween(13 * DAY, 21 * DAY)).toBe(3 * DAY)
    expect(growableSecondsBetween(10 * DAY, 10 * DAY)).toBe(0)
    expect(growableSecondsBetween(10 * DAY, 5 * DAY)).toBe(0)
  })

  it('成熟时长：疏林 8 个生长期日、密林 12 个', () => {
    expect([plantingMatureSeconds('sparse'), plantingMatureSeconds('dense')]).toEqual([
      PLANTING_SPARSE_GAME_DAYS * DAY,
      PLANTING_DENSE_GAME_DAYS * DAY,
    ])
  })
})

describe('补种选格', () => {
  it('权重是地形概率 ÷ 距离：越近越重，距离 0 不选', () => {
    expect([plantingWeightOf(1, 1), plantingWeightOf(1, 2), plantingWeightOf(0.7, 1)]).toEqual([
      1, 0.5, 0.7,
    ])
    expect([plantingWeightOf(1, 0), plantingWeightOf(-1, 2)]).toEqual([0, 0])
  })

  it('轮盘按权重挑：roll 落在第一格 / 最后一格 / 空表 / 全 0', () => {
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
  it('森林按 FOREST_SPARSE 分密 / 疏，草地草甸只出疏林，别的地形不长', () => {
    const around = Array.from({ length: 20 }, (_, index) => ({ col: index, row: 0 }))
    const forest = new Set(around.map((coord) => plantingCoverOf(coord, 'forest', 7)))
    expect(forest).toEqual(new Set(['dense', 'sparse']))
    expect(plantingCoverOf({ col: 0, row: 0 }, 'grass', 7)).toBe('sparse')
    expect(plantingCoverOf({ col: 0, row: 0 }, 'meadow', 7)).toBe('sparse')
    expect(plantingCoverOf({ col: 0, row: 0 }, 'rocky', 7)).toBeUndefined()
    expect(plantingCoverOf({ col: 0, row: 0 }, 'lake', 7)).toBeUndefined()
  })

  it('同一格同一覆盖永远同一片树；棵数与木头都落在既有区间', () => {
    const coord = { col: 3, row: 4 }
    const first = plantedTreesAt(coord, 'sparse', 11)
    expect(plantedTreesAt(coord, 'sparse', 11)).toEqual(first)
    expect(plantedTreesAt({ col: 4, row: 4 }, 'sparse', 11)).not.toEqual(first)
    expect(first.every((tree) => tileKey(tree) === tileKey(coord))).toBe(true)
    expect(first.length).toBeGreaterThanOrEqual(2)
    expect(first.length).toBeLessThanOrEqual(3)
    expect(first.every((tree) => tree.wood >= 60 && tree.wood <= 80)).toBe(true)
    const dense = plantedTreesAt(coord, 'dense', 11)
    expect(dense.length).toBeGreaterThanOrEqual(3)
    expect(dense.length).toBeLessThanOrEqual(5)
  })
})
