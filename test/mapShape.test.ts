import { describe, expect, it } from 'vitest'
import { largestComponent, localKey, tileCenter } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { DEFAULT_MAP_SEED } from '@src/game/core/balance'
import {
  shapeBounds,
  shapeMap,
  tileCountForSeed,
} from '@src/game/core/hex/mapShape'

const AREA = GRID_FRAME.cols * GRID_FRAME.rows
const MIN_COUNT = Math.round(AREA * 0.6)
const MAX_COUNT = Math.round(AREA * 0.7)

describe('地图形状', () => {
  it('同一 seed 同一块地：两次生成的集合完全一致', () => {
    const first = shapeMap(GRID_FRAME, DEFAULT_MAP_SEED)
    const second = shapeMap(GRID_FRAME, DEFAULT_MAP_SEED)

    expect([...first.inside].sort((a, b) => a - b)).toEqual(
      [...second.inside].sort((a, b) => a - b),
    )
    expect(first.cells).toEqual(second.cells)
  })

  it('面积落在帧的 60%–70%，且是一整块连通的格子', () => {
    for (const seed of [DEFAULT_MAP_SEED, 1, 42, 2026]) {
      const shape = shapeMap(GRID_FRAME, seed)

      expect(shape.inside.size).toBeGreaterThanOrEqual(MIN_COUNT)
      expect(shape.inside.size).toBeLessThanOrEqual(MAX_COUNT)
      expect(largestComponent(shape.inside, GRID_FRAME).size).toBe(shape.inside.size)
      // cells 与 inside 描述同一批格子
      expect(shape.cells.length).toBe(shape.inside.size)
      for (const cell of shape.cells) {
        expect(shape.inside.has(localKey(GRID_FRAME, cell.col, cell.row))).toBe(true)
      }
    }
  })

  it('目标格数始终在 60%–70% 之间，种子不同目标可以不同', () => {
    const counts = new Set<number>()
    for (let seed = 0; seed < 50; seed++) {
      const count = tileCountForSeed(seed, GRID_FRAME)
      expect(count).toBeGreaterThanOrEqual(MIN_COUNT)
      expect(count).toBeLessThanOrEqual(MAX_COUNT)
      counts.add(count)
    }
    expect(counts.size).toBeGreaterThan(1)
  })

  it('取景包围盒包住所有格子中心', () => {
    const shape = shapeMap(GRID_FRAME, DEFAULT_MAP_SEED)
    const bounds = shapeBounds(shape)

    for (const cell of shape.cells) {
      const center = tileCenter(cell.col, cell.row)
      expect(Math.abs(center.x - bounds.center.x)).toBeLessThanOrEqual(bounds.width / 2)
      expect(Math.abs(center.z - bounds.center.z)).toBeLessThanOrEqual(bounds.depth / 2)
    }
  })
})
