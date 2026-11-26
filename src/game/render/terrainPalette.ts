/**
 * 地形配色：地形 → 顶点色的唯一一处映射。
 *
 * 绿阶与湖取自 cozy-isles 的春季地面色板；石头改成更中性的冷灰，和暖绿地面分开。
 * 顶点色按线性工作空间提交（sRGB 十六进制先走 `Color` 转一次），
 * 直接塞 sRGB 值会被当成线性值，再编码输出就整片发白。
 *
 * `flat` 与 `lake` 各有两种面孔，按格哈希五五开；同 seed 永远同一张斑图。
 */
import { Color } from 'three/webgpu'
import type { Terrain } from '@src/game/core/hex/terrain'
import { hash2 } from '@src/game/core/random'

export const TERRAIN_COLORS: Record<Terrain, string> = {
  flat: '#f8fdf2',
  meadow: '#dfeac0',
  gravel: '#d0d4d6',
  grass: '#cbdf9b',
  forest: '#b2cc78',
  rocky: '#b7bdc0',
  lake: '#c4eff9',
  deeplake: '#68bddb',
}

/** flat 的第二种配色：稍深的浅草色，和底色 50/50 混着铺 */
export const FLAT_EARTH = '#f3fae8'
/** 浅水的第二种配色：比底色稍深一档，水面不至于一块死平 */
export const LAKE_DEEPEN = '#a5e1f5'

/** 土黄判定的盐值：换它等于重洗一遍土黄斑块 */
const FLAT_EARTH_SALT = 0x68e31da4
/** 浅水深一档判定的盐值：和土黄那条流分开 */
const LAKE_DEEPEN_SALT = 0x9e3779b1

/** 这一格 flat 是不是土黄（按格哈希五五开） */
function isFlatEarth(col: number, row: number, seed: number): boolean {
  return hash2(col, row, seed ^ FLAT_EARTH_SALT) < 0.5
}

/** 这一格 lake 是不是稍深那一档（按格哈希五五开） */
function isLakeDeepen(col: number, row: number, seed: number): boolean {
  return hash2(col, row, seed ^ LAKE_DEEPEN_SALT) < 0.5
}

/** 十六进制 → 顶点色用的线性三元组；同色只转一次 */
const linearCache = new Map<string, readonly [number, number, number]>()

function rgbOf(hex: string): readonly [number, number, number] {
  const cached = linearCache.get(hex)
  if (cached !== undefined) return cached
  const color = new Color(hex)
  const rgb = [color.r, color.g, color.b] as const
  linearCache.set(hex, rgb)
  return rgb
}

export function colorOf(
  terrain: Terrain,
  col: number,
  row: number,
  seed: number,
): readonly [number, number, number] {
  if (terrain === 'flat') {
    return rgbOf(isFlatEarth(col, row, seed) ? FLAT_EARTH : TERRAIN_COLORS.flat)
  }
  if (terrain === 'lake' && isLakeDeepen(col, row, seed)) return rgbOf(LAKE_DEEPEN)
  return rgbOf(TERRAIN_COLORS[terrain])
}
