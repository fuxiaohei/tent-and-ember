import { describe, expect, it } from 'vitest'
import { Color } from 'three/webgpu'
import {
  colorOf,
  FLAT_EARTH,
  LAKE_DEEPEN,
  TERRAIN_COLORS,
} from '@src/game/render/terrainPalette'

/** 顶点色的线性三元组 → sRGB 十六进制（和配色表同一套取值，方便对照） */
const toHex = (rgb: readonly [number, number, number]): string =>
  '#' + new Color().setRGB(rgb[0], rgb[1], rgb[2]).getHexString()

/** 线性亮度：比较两档色的明暗 */
const luminance = (rgb: readonly [number, number, number]): number =>
  0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]

describe('地形配色', () => {
  it('flat 按格五五开分成浅草与淡土黄，同 seed 稳定、换 seed 重洗', () => {
    let base = 0
    let earth = 0
    for (let row = 0; row < 40; row++) {
      for (let col = 0; col < 30; col++) {
        const hex = toHex(colorOf('flat', col, row, 7))
        if (hex === TERRAIN_COLORS.flat) base++
        else if (hex === FLAT_EARTH) earth++
      }
    }

    expect(base + earth).toBe(1200)
    expect(earth / 1200).toBeGreaterThan(0.45)
    expect(earth / 1200).toBeLessThan(0.55)

    const strip = (seed: number): string =>
      Array.from({ length: 40 }, (_, col) => toHex(colorOf('flat', col, 9, seed))).join()
    expect(colorOf('flat', 3, 9, 7)).toEqual(colorOf('flat', 3, 9, 7))
    expect(strip(7)).not.toBe(strip(8))
  })

  it('lake 按格五五开分成两档浅水，都比 deeplake 浅', () => {
    const shades = new Set<string>()
    let deepened = 0
    for (let row = 0; row < 40; row++) {
      for (let col = 0; col < 30; col++) {
        const hex = toHex(colorOf('lake', col, row, 7))
        shades.add(hex)
        if (hex !== TERRAIN_COLORS.lake) deepened++
      }
    }

    expect(shades.size).toBe(2)
    expect(shades.has(TERRAIN_COLORS.lake)).toBe(true)
    expect(shades.has(TERRAIN_COLORS.deeplake)).toBe(false)
    expect(deepened / 1200).toBeGreaterThan(0.45)
    expect(deepened / 1200).toBeLessThan(0.55)

    // 明暗顺序：浅水 > 稍深一档 > 深水
    const shallow = new Color(TERRAIN_COLORS.lake).toArray().slice(0, 3) as [number, number, number]
    const deepen = new Color(LAKE_DEEPEN).toArray().slice(0, 3) as [number, number, number]
    const deep = colorOf('deeplake', 1, 1, 7)
    expect(luminance(shallow)).toBeGreaterThan(luminance(deepen))
    expect(luminance(deepen)).toBeGreaterThan(luminance(deep))
  })

  it('同 seed 同格永远同色', () => {
    for (const terrain of ['meadow', 'grass', 'forest', 'rocky', 'gravel', 'deeplake'] as const) {
      expect(colorOf(terrain, 4, 6, 11)).toEqual(colorOf(terrain, 4, 6, 11))
    }
    expect(colorOf('lake', 4, 6, 11)).toEqual(colorOf('lake', 4, 6, 11))
  })
})
