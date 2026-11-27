import { describe, expect, it } from 'vitest'
import { GRID_COLS, GRID_ROWS } from '@src/game/core/balance'
import {
  HEX_SIZE,
  edgeEndpoints,
  inFrame,
  neighborCoord,
  tileCenter,
  type HexPoint,
} from '@src/game/core/hex/coords'
import {
  GRID_FRAME,
  HEX_FILL_VERTICES,
  buildEdgeSegments,
  buildFillPositions,
  gridCells,
} from '@src/game/core/hex/grid'

/**
 * 端点 → 键：抹掉 1e-6 以下的噪声，并把 -0 归成 0
 * （相邻两格各自算同一条边会出现 -0.000000 与 0.000000 两种写法）。
 */
function pointKey(point: HexPoint): string {
  const round = (value: number): string => (Math.abs(value) < 1e-6 ? 0 : value).toFixed(6)
  return `${round(point.x)},${round(point.z)}`
}

/** 一条边的键：两端点排序后拼接，方向无关 */
function edgeKey(a: HexPoint, b: HexPoint): string {
  return [pointKey(a), pointKey(b)].sort().join('|')
}

/** 把紧凑线段数组（w x1 z1 x2 z2）拆成一条条边 */
function segmentsOf(lines: readonly number[]): Array<[HexPoint, HexPoint]> {
  const edges: Array<[HexPoint, HexPoint]> = []
  for (let index = 0; index < lines.length; index += 4) {
    edges.push([
      { x: lines[index]!, z: lines[index + 1]! },
      { x: lines[index + 2]!, z: lines[index + 3]! },
    ])
  }
  return edges
}

describe('网格几何', () => {
  it('地块网格线：内部线两侧都在块内、轮廓线一侧在块外，且每条边只出现一次', () => {
    // 不规则测试块：一块主体 + 一条向外的短臂
    const isInside = (col: number, row: number): boolean =>
      (col >= 3 && col <= 8 && row >= 2 && row <= 6) || (col >= 9 && col <= 10 && row >= 4 && row <= 5)

    const segments = buildEdgeSegments(GRID_COLS, GRID_ROWS, isInside)
    const innerEdges = segmentsOf(segments.inner).map(([a, b]) => edgeKey(a, b))
    const boundaryEdges = segmentsOf(segments.boundary).map(([a, b]) => edgeKey(a, b))
    const inner = new Set(innerEdges)
    const boundary = new Set(boundaryEdges)

    // 一组内不重复，两组之间不重叠
    expect(inner.size).toBe(innerEdges.length)
    expect(boundary.size).toBe(boundaryEdges.length)
    for (const key of boundaryEdges) expect(inner.has(key)).toBe(false)

    // 从块内格子枚举应有的两类边
    const expectedInner = new Set<string>()
    const expectedBoundary = new Set<string>()
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (!isInside(col, row)) continue
        const center = tileCenter(col, row)
        for (let edge = 0; edge < 6; edge++) {
          const [from, to] = edgeEndpoints(edge)
          const key = edgeKey(
            { x: center.x + from.x, z: center.z + from.z },
            { x: center.x + to.x, z: center.z + to.z },
          )
          const neighbor = neighborCoord(col, row, edge)
          const neighborInside =
            inFrame(GRID_FRAME, neighbor.col, neighbor.row) && isInside(neighbor.col, neighbor.row)
          ;(neighborInside ? expectedInner : expectedBoundary).add(key)
        }
      }
    }

    expect(inner).toEqual(expectedInner)
    expect(boundary).toEqual(expectedBoundary)
    // 块外格子不产出任何线
    expect(inner.size + boundary.size).toBe(expectedInner.size + expectedBoundary.size)
  })

  it('填充面片铺满每一格：面积合计等于格子数 × 正六边形面积，且全部贴地', () => {
    const cells = gridCells(GRID_COLS, GRID_ROWS)
    const positions = buildFillPositions(cells)
    expect(positions.length).toBe(cells.length * HEX_FILL_VERTICES * 3)

    let area = 0
    const heights = new Set<number>()
    for (let index = 0; index + 8 < positions.length; index += 9) {
      const ax = positions[index]!
      const az = positions[index + 2]!
      const bx = positions[index + 3]!
      const bz = positions[index + 5]!
      const cx = positions[index + 6]!
      const cz = positions[index + 8]!
      // x-z 平面上的三角形面积（叉积绝对值 / 2）
      area += Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2
      heights.add(positions[index + 1]!)
    }

    const hexArea = (3 * Math.sqrt(3) * HEX_SIZE * HEX_SIZE) / 2
    expect(area).toBeCloseTo(cells.length * hexArea, 6)
    expect([...heights]).toEqual([0])
  })
})