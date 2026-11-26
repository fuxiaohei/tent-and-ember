/**
 * 网格常量与整块网格的几何构建。
 *
 * 只产出坐标数组，不依赖 three / DOM —— 渲染层拿去建几何体，测试直接验数字。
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
  /** 格与格之间的网格线 */
  readonly inner: number[]
  /** 网格外框：只在帧边界上画，边界收得住 */
  readonly border: number[]
}

/**
 * 整块网格的边线段，按「内部线 / 外框」分组。
 *
 * 内部边只画一次 —— 只输出 E / SE / SW 三个方向，另一侧由邻居格补上就重复了；
 * 朝向帧外的边属于外框，整条都画。
 */
export function buildEdgeSegments(cols: number, rows: number): EdgeSegments {
  const inner: number[] = []
  const border: number[] = []
  const frame: TileFrame = { cols, rows }

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const center = tileCenter(col, row)
      for (let edge = 0; edge < 6; edge++) {
        const neighbor = neighborCoord(col, row, edge)
        const outside = !inFrame(frame, neighbor.col, neighbor.row)
        // 内部边只画一次；越界的边是外框
        if (!outside && edge >= 3) continue
        const [from, to] = edgeEndpoints(edge)
        ;(outside ? border : inner).push(
          center.x + from.x,
          center.z + from.z,
          center.x + to.x,
          center.z + to.z,
        )
      }
    }
  }

  return { inner, border }
}

/** 一格面片的顶点数：6 个三角形 × 3 个顶点 */
export const HEX_FILL_VERTICES = 18

/**
 * 六边形面片的位置数组（紧凑 → three 的 xyz 三元组）。
 *
 * 每格用中心点做扇形拆成 6 个三角形 —— 32 × 40 = 1280 格，量很小，不值得上索引几何体。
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