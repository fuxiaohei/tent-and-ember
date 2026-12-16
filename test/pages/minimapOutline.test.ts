/**
 * minimap 外沿规则:邻居不在集合内的边才画,帧边格的出帧邻居算外沿。
 * 全图海岸线与主岛高亮圈共用 outlineOf,这里守几何规则。
 */
import { describe, expect, it } from 'vitest'
import { localKey, neighborCoord, type TileFrame } from '@src/game/core/hex/coords'
import type { TerrainTile } from '@src/game/core/hex/terrain'
import { outlineOf } from '@src/pages/start/MiniMap'

const FRAME: TileFrame = { cols: 8, rows: 8 }
const tile = (col: number, row: number): TerrainTile => ({ col, row, terrain: 'meadow' })
const segments = (d: string): number => d.split('M').filter((part) => part !== '').length

describe('outlineOf 外沿规则', () => {
  it('单格 6 条边;相邻两格共享边不画,共 10 条', () => {
    const a = tile(3, 3)
    const near = neighborCoord(a.col, a.row, 0)
    const b = tile(near.col, near.row)
    const keyA = localKey(FRAME, a.col, a.row)
    const both = new Set([keyA, localKey(FRAME, b.col, b.row)])
    expect(segments(outlineOf(FRAME, new Set([keyA]), [a]))).toBe(6)
    expect(segments(outlineOf(FRAME, both, [a, b]))).toBe(10)
  })

  it('帧角格的外沿含出帧邻居;空格表回空串', () => {
    const corner = tile(0, 0)
    expect(segments(outlineOf(FRAME, new Set([localKey(FRAME, 0, 0)]), [corner]))).toBe(6)
    expect(outlineOf(FRAME, new Set(), [])).toBe('')
  })
})
