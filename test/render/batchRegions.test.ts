import { describe, expect, it } from 'vitest'
import type { TileCoord, TileFrame } from '@src/game/core/hex/coords'
import { regionCountOf, regionOf } from '@src/game/render/batchRegions'

const FRAME: TileFrame = { cols: 32, rows: 40 }

describe('合批区域', () => {
  it('每轴块数按座数分档：48 / 192 两处边界算进小的一档', () => {
    const cases: [number, number][] = [
      [0, 1],
      [48, 1],
      [49, 2],
      [192, 2],
      [193, 3],
    ]
    expect(cases.map(([places]) => regionCountOf(places))).toEqual(cases.map(([, count]) => count))
  })

  it('2×2 按格子坐标切四块：边界格归后一块，越界坐标钳在最后一块', () => {
    const cells: [TileCoord, number][] = [
      [{ col: 0, row: 0 }, 0],
      [{ col: 15, row: 19 }, 0],
      [{ col: 16, row: 0 }, 1],
      [{ col: 0, row: 20 }, 2],
      [{ col: 31, row: 39 }, 3],
      // 图上不该有这号格子；万一有，也不能算出 [0, 4) 之外的区域号
      [{ col: 40, row: 60 }, 3],
    ]
    expect(cells.map(([coord]) => regionOf(coord, FRAME, 2))).toEqual(
      cells.map(([, region]) => region),
    )
  })

  it('一块（count = 1）时哪一格都是 0 号', () => {
    const offRange: string[] = []
    for (let col = 0; col < FRAME.cols; col += 3) {
      for (let row = 0; row < FRAME.rows; row += 4) {
        if (regionOf({ col, row }, FRAME, 1) !== 0) offRange.push(`${col},${row}`)
      }
    }
    expect(offRange).toEqual([])
  })

  it('3×3 的块号铺满 [0, 9)', () => {
    const regions = new Set<number>()
    for (let col = 0; col < FRAME.cols; col += 3) {
      for (let row = 0; row < FRAME.rows; row += 4) {
        regions.add(regionOf({ col, row }, FRAME, 3))
      }
    }
    expect([...regions].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 9 }, (_, region) => region),
    )
  })
})
