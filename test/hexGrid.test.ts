import { describe, expect, it } from 'vitest'
import {
  HEX_SIZE,
  edgeEndpoints,
  inFrame,
  neighborCoord,
  tileCenter,
  type HexPoint,
} from '@src/game/core/hex/coords'
import {
  GRID_COLS,
  GRID_FRAME,
  GRID_ROWS,
  HEX_FILL_VERTICES,
  buildEdgeSegments,
  buildFillPositions,
  gridCells,
} from '@src/game/core/hex/grid'

/**
 * 端点 → 归一化的键。
 * 先抹到微米级（1e-16 的误差不能把同一条边拆成两条），再把 -0 归成 0 ——
 * 相邻两格各自算出来的端点可能一个是 0、一个是 -1e-16，`toFixed` 会给出两种写法。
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
  it('网格线不重不漏：内部线 + 外框正好覆盖每一格的六条边，外框只在帧边界上', () => {
    const expected = new Set<string>()
    const boundary = new Set<string>()

    for (const cell of gridCells(GRID_COLS, GRID_ROWS)) {
      const center = tileCenter(cell.col, cell.row)
      for (let edge = 0; edge < 6; edge++) {
        const [from, to] = edgeEndpoints(edge)
        const key = edgeKey(
          { x: center.x + from.x, z: center.z + from.z },
          { x: center.x + to.x, z: center.z + to.z },
        )
        expected.add(key)
        const neighbor = neighborCoord(cell.col, cell.row, edge)
        if (!inFrame(GRID_FRAME, neighbor.col, neighbor.row)) boundary.add(key)
      }
    }

    const segments = buildEdgeSegments(GRID_COLS, GRID_ROWS)
    const inner = new Set(segmentsOf(segments.inner).map(([a, b]) => edgeKey(a, b)))
    const border = new Set(segmentsOf(segments.border).map(([a, b]) => edgeKey(a, b)))

    // 每一格都有六条边；内部线与外框之间不能互相重复
    for (const key of border) expect(inner.has(key)).toBe(false)
    expect(inner.size + border.size).toBe(expected.size)
    // 全部覆盖
    for (const key of expected) expect(inner.has(key) || border.has(key)).toBe(true)
    // 分组正确：外框 = 朝向帧外的边，内部线 = 其余
    expect(border).toEqual(boundary)
    expect(inner.size).toBe(expected.size - boundary.size)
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