/**
 * 覆盖范围（`coverageCells`）的虚线轮廓：把范围边缘切成一段段短条。
 *
 * 只画「范围与范围外」之间的边：两格都在范围里的内部边跳过，一圈下来就是范围的外沿。
 * 线宽与虚实都由调用方按屏幕像素折成世界单位传进来 —— 缩放时屏幕上的粗细不变。
 *
 * 只产出位置数组，不依赖材质与场景。
 */
import {
  edgeEndpoints,
  neighborCoord,
  tileCenter,
  tileKey,
  type TileCoord,
} from '@src/game/core/hex/coords'

/**
 * 一条边上的虚线：`piece` 长、`gap` 隔开，两端与边端对齐。
 * 段数取整后再等分，短边至少一段，不会剩半截。
 */
function pushDashes(
  positions: number[],
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  band: number,
  dash: number,
  gap: number,
  y: number,
): void {
  const dx = toX - fromX
  const dz = toZ - fromZ
  const length = Math.hypot(dx, dz)
  if (!(length > 0)) return
  const count = Math.max(1, Math.round(length / (dash + gap)))
  const piece = (length - (count - 1) * gap) / count
  // 沿边的单位向量与它的法线（条宽方向）
  const ux = dx / length
  const uz = dz / length
  const halfBand = band / 2
  const nx = -uz * halfBand
  const nz = ux * halfBand
  for (let index = 0; index < count; index++) {
    const start = index * (piece + gap)
    const end = start + piece
    const x0 = fromX + ux * start
    const z0 = fromZ + uz * start
    const x1 = fromX + ux * end
    const z1 = fromZ + uz * end
    positions.push(
      x0 + nx, y, z0 + nz,
      x1 + nx, y, z1 + nz,
      x1 - nx, y, z1 - nz,
      x0 + nx, y, z0 + nz,
      x1 - nx, y, z1 - nz,
      x0 - nx, y, z0 - nz,
    )
  }
}

/** 范围外沿的虚线位置数组：每段两个三角形，共 18 个数 */
export function buildCoverageOutline(
  cells: readonly TileCoord[],
  band: number,
  dash: number,
  gap: number,
  y = 0,
): number[] {
  const region = new Set(cells.map(tileKey))
  const positions: number[] = []
  for (const cell of cells) {
    const center = tileCenter(cell.col, cell.row)
    for (let edge = 0; edge < 6; edge++) {
      if (region.has(tileKey(neighborCoord(cell.col, cell.row, edge)))) continue
      const [from, to] = edgeEndpoints(edge)
      pushDashes(
        positions,
        center.x + from.x,
        center.z + from.z,
        center.x + to.x,
        center.z + to.z,
        band,
        dash,
        gap,
        y,
      )
    }
  }
  return positions
}
