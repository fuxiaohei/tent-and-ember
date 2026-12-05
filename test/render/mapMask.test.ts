import { describe, expect, it } from 'vitest'
import { frameRect, inFrame, tileCenter, type TileFrame } from '@src/game/core/hex/coords'
import type { TileMap } from '@src/game/core/hex/tiles'
import { buildMapMask } from '@src/game/render/mapMask'

const FRAME: TileFrame = { cols: 3, rows: 3 }
const RECT = frameRect(FRAME)

/** 只有中心 (1,1) 一格在地块内；没有地面元素，去掉元素是空操作 */
const TILES: TileMap = {
  get: (coord) =>
    inFrame(FRAME, coord.col, coord.row)
      ? { inside: coord.col === 1 && coord.row === 1, terrain: 'flat' }
      : undefined,
  withoutElement: () => TILES,
  withElement: () => TILES,
}

describe('地块遮罩', () => {
  it('分辨率够细，边界有羽化过渡，不是硬 0/255 台阶', () => {
    const mask = buildMapMask(FRAME, TILES)
    const data = mask.texture.image.data as Uint8Array
    const width = mask.width
    const rectWidth = RECT.maxX - RECT.minX
    const rectDepth = RECT.maxZ - RECT.minZ

    const indexAt = (x: number, z: number): number => {
      const col = Math.floor(((x - RECT.minX) / rectWidth) * width)
      const row = Math.floor(((z - RECT.minZ) / rectDepth) * mask.height)
      return row * width + col
    }

    const center = tileCenter(1, 1)
    expect(data[indexAt(center.x, center.z)]).toBe(255)
    expect(data[indexAt(RECT.minX + 0.5, RECT.minZ + 0.5)]).toBe(0)

    // 从格心偏 0.4 个单位横扫，穿过羽化后的地块边界：应出现若干中间值
    const scanZ = center.z + 0.4
    const fractional: number[] = []
    for (let x = center.x - 1.2; x <= center.x + 1.2; x += 1 / 32) {
      const value = data[indexAt(x, scanZ)]!
      if (value > 0 && value < 255) fractional.push(value)
    }

    expect(width).toBeGreaterThanOrEqual(Math.ceil(rectWidth * 8))
    expect(fractional.length).toBeGreaterThanOrEqual(2)
    expect(fractional.some((value) => value > 32 && value < 223)).toBe(true)
  })
})
