import { describe, expect, it } from 'vitest'
import { HEX_FILL_VERTICES } from '@src/game/core/hex/grid'
import {
  LAKE_FLIP_START,
  buildLakeFlipAttributes,
  buildLakeShimmerAttributes,
  lakeFlipWaveAt,
} from '@src/game/render/lakeShimmer'

const CELLS = [
  { col: 0, row: 0 },
  { col: 3, row: 2 },
  { col: 7, row: 9 },
]

describe('湖面波光与翻色参数', () => {
  it('波光每格铺满顶点且同 seed 稳定；深水不翻色', () => {
    const shimmer = buildLakeShimmerAttributes(CELLS, 7)
    expect(shimmer.phase).toHaveLength(CELLS.length * HEX_FILL_VERTICES)
    expect(shimmer.rate).toHaveLength(CELLS.length * HEX_FILL_VERTICES)

    for (let cell = 0; cell < CELLS.length; cell++) {
      const start = cell * HEX_FILL_VERTICES
      const phases = new Set(shimmer.phase.slice(start, start + HEX_FILL_VERTICES))
      const rates = new Set(shimmer.rate.slice(start, start + HEX_FILL_VERTICES))
      expect({
        onePhase: phases.size,
        oneRate: rates.size,
        rateInBand: shimmer.rate[start]! >= 0.22 && shimmer.rate[start]! <= 0.4,
      }).toEqual({ onePhase: 1, oneRate: 1, rateInBand: true })
    }

    expect(buildLakeShimmerAttributes(CELLS, 7)).toEqual(shimmer)
    expect(buildLakeShimmerAttributes(CELLS, 8)).not.toEqual(shimmer)

    // 深水不翻色：频率写 0；浅水才有非零频率
    const flip = buildLakeFlipAttributes(CELLS, 7, (cell) => cell.col !== 3)
    expect(flip.rate[0]).toBeGreaterThan(0)
    expect(flip.rate[HEX_FILL_VERTICES]).toBe(0)
    expect(flip.rate[HEX_FILL_VERTICES * 2]).toBeGreaterThan(0)
  })

  it('任一时刻只有少数浅水格翻到另一档', () => {
    // 30 × 10 格浅水，相位 / 频率按 seed 铺开
    const cells = Array.from({ length: 300 }, (_, index) => ({
      col: index % 30,
      row: Math.floor(index / 30),
    }))
    const flip = buildLakeFlipAttributes(cells, 7, () => true)

    let highest = 0
    for (let second = 0; second < 600; second += 0.5) {
      let flipped = 0
      for (let cell = 0; cell < cells.length; cell++) {
        const phase = flip.phase[cell * HEX_FILL_VERTICES]!
        const rate = flip.rate[cell * HEX_FILL_VERTICES]!
        if (lakeFlipWaveAt({ phase, rate }, second) > LAKE_FLIP_START) flipped++
      }
      highest = Math.max(highest, flipped / cells.length)
    }

    // 翻色只在波峰那一小段：任一采样时刻占比都远低于三成
    expect(highest).toBeGreaterThan(0.05)
    expect(highest).toBeLessThan(0.3)
  })
})
