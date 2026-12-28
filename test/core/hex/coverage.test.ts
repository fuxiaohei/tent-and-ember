/**
 * 采集范围格：六边形圆盘、图外不算。
 */
import { describe, expect, it } from 'vitest'
import { coverageCells } from '@src/game/core/hex/coverage'
import { tilesOf } from '@test/core/worldFixtures'

describe('范围格', () => {
  it('半径内的地块格（含心）；贴边的心被图外截掉一块', () => {
    const tiles = tilesOf({})
    const inner = coverageCells({ col: 2, row: 2 }, 1, tiles)
    expect({
      count: inner.length,
      center: inner.some((cell) => cell.col === 2 && cell.row === 2),
    }).toEqual({ count: 7, center: true })
    expect(coverageCells({ col: 0, row: 0 }, 1, tiles).length).toBeLessThan(7)
  })
})
