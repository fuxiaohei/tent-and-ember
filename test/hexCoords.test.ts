import { describe, expect, it } from 'vitest'
import {
  HEX_SIZE,
  edgeEndpoints,
  gridBounds,
  neighborCoord,
  tileAt,
  tileAtFramePoint,
  tileCenter,
  type HexPoint,
} from '@src/game/core/hex/coords'
import { GRID_COLS, GRID_ROWS } from '@src/game/core/balance'
import { GRID_FRAME, gridCells } from '@src/game/core/hex/grid'

/** 两条边是不是同一条（方向可以相反） */
function sameEdge(a: readonly HexPoint[], b: readonly HexPoint[]): boolean {
  const same = (p: HexPoint, q: HexPoint): boolean =>
    Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.z - q.z) < 1e-9
  return (same(a[0]!, b[0]!) && same(a[1]!, b[1]!)) || (same(a[0]!, b[1]!) && same(a[1]!, b[0]!))
}

describe('六边形坐标', () => {
  it('相邻两格共用同一条边：六个方向上的端点都对得上（奇数行 / 偶数行都验）', () => {
    // 两种奇偶行各取几格：包含帧边缘与内部的格子
    const samples = [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 1 },
      { col: 5, row: 3 },
      { col: 7, row: 8 },
    ]
    const mismatches: string[] = []

    for (const cell of samples) {
      const center = tileCenter(cell.col, cell.row)
      for (let edge = 0; edge < 6; edge++) {
        const [from, to] = edgeEndpoints(edge)
        const mine = [
          { x: center.x + from.x, z: center.z + from.z },
          { x: center.x + to.x, z: center.z + to.z },
        ]
        // 邻居的另一侧是第 edge+3 条边
        const neighbor = neighborCoord(cell.col, cell.row, edge)
        const neighborCenter = tileCenter(neighbor.col, neighbor.row)
        const [neighborFrom, neighborTo] = edgeEndpoints((edge + 3) % 6)
        const theirs = [
          { x: neighborCenter.x + neighborFrom.x, z: neighborCenter.z + neighborFrom.z },
          { x: neighborCenter.x + neighborTo.x, z: neighborCenter.z + neighborTo.z },
        ]
        if (!sameEdge(mine, theirs)) {
          mismatches.push(`${cell.col},${cell.row} 的第 ${edge} 条边`)
        }
      }
    }

    expect(mismatches).toEqual([])
  })

  it('odd-r 布局：同一行隔一个格宽，奇数行错半格，行与行纵向隔 1.5 个半径', () => {
    const tileWidth = Math.sqrt(3) * HEX_SIZE
    expect(tileCenter(1, 0).x - tileCenter(0, 0).x).toBeCloseTo(tileWidth)
    expect(tileCenter(0, 1).x - tileCenter(0, 0).x).toBeCloseTo(tileWidth / 2)
    expect(tileCenter(0, 1).z - tileCenter(0, 0).z).toBeCloseTo(1.5 * HEX_SIZE)
  })

  it('世界坐标 → 格子：格心回到自己，格内偏移不串格，帧外返回 null', () => {
    const samples = [
      { col: 0, row: 0 },
      { col: 5, row: 3 },
      { col: 7, row: 8 },
      { col: 31, row: 39 },
    ]
    for (const cell of samples) {
      const center = tileCenter(cell.col, cell.row)
      expect(tileAt(center.x, center.z)).toEqual(cell)
      // 格心附近挪一点仍命中同一格（六边形内切半径约 0.866）
      for (const [dx, dz] of [
        [0.3, 0],
        [0, 0.3],
        [-0.3, 0],
        [0, -0.3],
      ] as const) {
        expect(tileAt(center.x + dx, center.z + dz)).toEqual(cell)
      }
    }

    const inside = tileCenter(10, 10)
    expect(tileAtFramePoint(GRID_FRAME, inside.x, inside.z)).toEqual({ col: 10, row: 10 })
    expect(tileAtFramePoint(GRID_FRAME, -100, -100)).toBeNull()
    expect(tileAtFramePoint(GRID_FRAME, 1000, 1000)).toBeNull()
  })

  it('包围盒把整块网格包住并贴着边：所有格心在盒内，最外圈离盒边不超过一个半径', () => {
    const bounds = gridBounds(GRID_COLS, GRID_ROWS)
    const left = bounds.center.x - bounds.width / 2
    const right = bounds.center.x + bounds.width / 2
    const top = bounds.center.z - bounds.depth / 2
    const bottom = bounds.center.z + bounds.depth / 2

    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const cell of gridCells(GRID_COLS, GRID_ROWS)) {
      const center = tileCenter(cell.col, cell.row)
      minX = Math.min(minX, center.x)
      maxX = Math.max(maxX, center.x)
      minZ = Math.min(minZ, center.z)
      maxZ = Math.max(maxZ, center.z)
    }

    expect(minX).toBeGreaterThanOrEqual(left)
    expect(maxX).toBeLessThanOrEqual(right)
    expect(minZ).toBeGreaterThanOrEqual(top)
    expect(maxZ).toBeLessThanOrEqual(bottom)
    // 贴边：包围盒只比最外圈格心多出半个格宽 / 一个半径
    expect(minX - left).toBeLessThanOrEqual(HEX_SIZE)
    expect(right - maxX).toBeLessThanOrEqual(HEX_SIZE)
    expect(minZ - top).toBeLessThanOrEqual(HEX_SIZE)
    expect(bottom - maxZ).toBeLessThanOrEqual(HEX_SIZE)
  })
})