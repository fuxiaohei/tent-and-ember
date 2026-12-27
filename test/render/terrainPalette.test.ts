import { describe, expect, it } from 'vitest'
import { Color, SRGBColorSpace } from 'three/webgpu'
import {
  colorOf,
  DEEPLAKE_FROZEN,
  FLAT_AUTUMN,
  FLAT_EARTH,
  FLAT_EARTH_AUTUMN,
  FLAT_EARTH_WINTER,
  FLAT_WINTER,
  LAKE_DEEPEN,
  LAKE_FROZEN,
  LAKE_FROZEN_DEEPEN,
  lakePairSum,
  TERRAIN_COLORS,
} from '@src/game/render/terrainPalette'

/** 顶点色的线性三元组 → sRGB 十六进制（和配色表同一套取值，方便对照） */
const toHex = (rgb: readonly [number, number, number]): string =>
  '#' + new Color().setRGB(rgb[0], rgb[1], rgb[2]).getHexString()

/** 线性亮度：比较两档色的明暗 */
const luminance = (rgb: readonly [number, number, number]): number =>
  0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]

describe('地形配色', () => {
  it('flat 与 lake 都按格五五开分两档；lake 两档都比深水浅', () => {
    let base = 0
    let earth = 0
    for (let row = 0; row < 40; row++) {
      for (let col = 0; col < 30; col++) {
        const hex = toHex(colorOf('flat', col, row, 7))
        if (hex === TERRAIN_COLORS.flat) base++
        else if (hex === FLAT_EARTH) earth++
      }
    }

    expect({ total: base + earth, balanced: earth / 1200 > 0.45 && earth / 1200 < 0.55 }).toEqual({
      total: 1200,
      balanced: true,
    })

    const strip = (seed: number): string =>
      Array.from({ length: 40 }, (_, col) => toHex(colorOf('flat', col, 9, seed))).join()
    expect(colorOf('flat', 3, 9, 7)).toEqual(colorOf('flat', 3, 9, 7))
    expect(strip(7)).not.toBe(strip(8))

    // lake 按格五五开分成两档浅水，都比 deeplake 浅
    const shades = new Set<string>()
    let deepened = 0
    for (let row = 0; row < 40; row++) {
      for (let col = 0; col < 30; col++) {
        const hex = toHex(colorOf('lake', col, row, 7))
        shades.add(hex)
        if (hex !== TERRAIN_COLORS.lake) deepened++
      }
    }

    expect({
      shades: shades.size,
      hasShallow: shades.has(TERRAIN_COLORS.lake),
      hasDeep: shades.has(TERRAIN_COLORS.deeplake),
      balanced: deepened / 1200 > 0.45 && deepened / 1200 < 0.55,
    }).toEqual({ shades: 2, hasShallow: true, hasDeep: false, balanced: true })

    // 明暗顺序：浅水 > 稍深一档 > 深水
    const shallow = new Color(TERRAIN_COLORS.lake).toArray().slice(0, 3) as [number, number, number]
    const deepen = new Color(LAKE_DEEPEN).toArray().slice(0, 3) as [number, number, number]
    const deep = colorOf('deeplake', 1, 1, 7)
    expect({
      shallowOverDeepen: luminance(shallow) > luminance(deepen),
      deepenOverDeep: luminance(deepen) > luminance(deep),
    }).toEqual({ shallowOverDeepen: true, deepenOverDeep: true })
  })

  it('绿阶守住明度阶梯：flat 最浅，草地与林地一层比一层深', () => {
    const lumaOf = (terrain: 'flat' | 'meadow' | 'grass' | 'forest'): number =>
      luminance(colorOf(terrain, 2, 4, 9))
    expect({
      flatOverMeadow: lumaOf('flat') > lumaOf('meadow'),
      meadowOverGrass: lumaOf('meadow') > lumaOf('grass'),
      grassOverForest: lumaOf('grass') > lumaOf('forest'),
    }).toEqual({ flatOverMeadow: true, meadowOverGrass: true, grassOverForest: true })
  })
})

describe('地面换季', () => {
  const distance = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
  ): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  /** 顶点色的线性三元组 → 屏幕上看到的那一档 HSL（色相按度、饱和度 0–1） */
  const hslOf = (rgb: readonly [number, number, number]): { h: number; s: number } => {
    const { h, s } = new Color().setRGB(rgb[0], rgb[1], rgb[2]).getHSL(
      { h: 0, s: 0, l: 0 },
      SRGBColorSpace,
    )
    return { h: h * 360, s }
  }

  it('春夏都是原色，秋草转暖、冬地转淡发白；空地两层斑块同步换色', () => {
    const spring = colorOf('grass', 2, 4, 9)
    const autumn = colorOf('grass', 2, 4, 9, 'autumn')
    const winter = colorOf('grass', 2, 4, 9, 'winter')
    const summer = colorOf('grass', 2, 4, 9, 'summer')

    expect({
      summerSameAsSpring: summer.every((value, index) => value === spring[index]),
      autumnWarms: autumn[0]! > autumn[2]!,
      winterDesaturates: hslOf(winter).s < hslOf(spring).s,
      winterLifts: luminance(winter) > luminance(spring),
    }).toEqual({
      summerSameAsSpring: true,
      autumnWarms: true,
      winterDesaturates: true,
      winterLifts: true,
    })

    /** 一片空地看到的颜色：底 / 土两层斑块各占一半 */
    const shadesOf = (season?: 'summer' | 'autumn' | 'winter'): Set<string> => {
      const shades = new Set<string>()
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          shades.add(toHex(colorOf('flat', col, row, 7, season)))
        }
      }
      return shades
    }

    expect(shadesOf()).toEqual(new Set([TERRAIN_COLORS.flat, FLAT_EARTH]))
    expect(shadesOf('summer')).toEqual(shadesOf())
    expect(shadesOf('autumn')).toEqual(new Set([FLAT_AUTUMN, FLAT_EARTH_AUTUMN]))
    expect(shadesOf('winter')).toEqual(new Set([FLAT_WINTER, FLAT_EARTH_WINTER]))

    const autumnFlat = colorOf('flat', 2, 4, 9, 'autumn')
    const winterFlat = colorOf('flat', 2, 4, 9, 'winter')
    expect(autumnFlat[0]).toBeGreaterThan(autumnFlat[2])
    expect(winterFlat[2]).toBeGreaterThanOrEqual(winterFlat[0])
  })

  it('秋天湖还是水，冬天整格冻成冰色（深浅两档仍分得开）', () => {
    expect(colorOf('lake', 2, 4, 9, 'autumn')).toEqual(colorOf('lake', 2, 4, 9))

    const frozenShallows = new Set([LAKE_FROZEN, LAKE_FROZEN_DEEPEN])
    for (let col = 0; col < 8; col++) {
      expect(frozenShallows.has(toHex(colorOf('lake', col, 4, 9, 'winter')))).toBe(true)
    }
    expect(toHex(colorOf('deeplake', 2, 4, 9, 'winter'))).toBe(DEEPLAKE_FROZEN)

    // 湖面靠「两档之和 − 当前档」翻色：冰面这一对也必须是两档冰色，翻过去不能是水
    const shallow = new Color(LAKE_FROZEN)
    const [sumR, sumG, sumB] = lakePairSum('winter')
    expect(sumR - shallow.r).toBeCloseTo(new Color(LAKE_FROZEN_DEEPEN).r, 5)
    expect(sumG - shallow.g).toBeCloseTo(new Color(LAKE_FROZEN_DEEPEN).g, 5)
    expect(sumB - shallow.b).toBeCloseTo(new Color(LAKE_FROZEN_DEEPEN).b, 5)
  })

  it('石头跟着换季只走两成，比草地小得多', () => {
    const shift = (terrain: 'rocky' | 'gravel' | 'grass' | 'forest'): number =>
      distance(colorOf(terrain, 2, 4, 9), colorOf(terrain, 2, 4, 9, 'winter'))

    expect(shift('rocky')).toBeGreaterThan(0)
    expect(shift('rocky')).toBeLessThan(shift('grass'))
    expect(shift('gravel')).toBeLessThan(shift('forest'))
  })
})
