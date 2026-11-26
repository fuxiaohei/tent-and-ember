/**
 * 网格常量与几何构建：只产出坐标数组，不依赖 three / DOM。
 */

import {
  HEX_CORNERS,
  edgeEndpoints,
  inFrame,
  neighborCoord,
  tileCenter,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'

/** 网格尺寸：32 列 × 40 行 */
export const GRID_COLS = 32
export const GRID_ROWS = 40

/** 网格帧（生成期与测试共用的局部坐标空间） */
export const GRID_FRAME: TileFrame = { cols: GRID_COLS, rows: GRID_ROWS }

/** 帧内全部格子（行优先） */
export function gridCells(cols: number, rows: number): TileCoord[] {
  const cells: TileCoord[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) cells.push({ col, row })
  }
  return cells
}

/** 网格线分组：每条边 4 个数（x1, z1, x2, z2） */
export interface EdgeSegments {
  /** 地块内部的网格线 */
  readonly inner: number[]
  /** 地块轮廓：一侧在内、一侧在外的边（含朝向帧外的边） */
  readonly boundary: number[]
}

/**
 * 网格线：只输出地块格子的边。
 *
 * 内部边只画一次（E / SE / SW 三个方向），另一侧由邻居补；
 * 邻居不在块内（块外或帧外）的边归轮廓，整条画。
 */
export function buildEdgeSegments(
  cols: number,
  rows: number,
  isInside: (col: number, row: number) => boolean,
): EdgeSegments {
  const inner: number[] = []
  const boundary: number[] = []
  const frame: TileFrame = { cols, rows }

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (!isInside(col, row)) continue
      const center = tileCenter(col, row)
      for (let edge = 0; edge < 6; edge++) {
        const neighbor = neighborCoord(col, row, edge)
        const neighborInside = inFrame(frame, neighbor.col, neighbor.row) && isInside(neighbor.col, neighbor.row)
        if (neighborInside && edge >= 3) continue
        const [from, to] = edgeEndpoints(edge)
        ;(neighborInside ? inner : boundary).push(
          center.x + from.x,
          center.z + from.z,
          center.x + to.x,
          center.z + to.z,
        )
      }
    }
  }

  return { inner, boundary }
}

/** 一格面片的顶点数：6 个三角形 × 3 个顶点 */
export const HEX_FILL_VERTICES = 18

/**
 * 六边形面片的位置数组：每格用中心做扇形拆 6 个三角形。
 */
export function buildFillPositions(cells: readonly TileCoord[], y = 0): number[] {
  const positions: number[] = []

  for (const cell of cells) {
    const center = tileCenter(cell.col, cell.row)
    for (let corner = 0; corner < 6; corner++) {
      const a = HEX_CORNERS[corner]!
      const b = HEX_CORNERS[(corner + 1) % 6]!
      positions.push(
        center.x,
        y,
        center.z,
        center.x + a.x,
        y,
        center.z + a.z,
        center.x + b.x,
        y,
        center.z + b.z,
      )
    }
  }

  return positions
}