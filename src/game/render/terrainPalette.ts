/**
 * 地形配色：基础色（`core/hex/terrainColors`）之外的斑驳档与季节变换。
 *
 * 绿阶与湖取自 cozy-isles 的春季地面色板；石头改成更中性的冷灰，和暖绿地面分开。
 * 顶点色按线性工作空间提交（sRGB 十六进制先走 `Color` 转一次），
 * 直接塞 sRGB 值会被当成线性值，再编码输出就整片发白。
 *
 * `flat` 与 `lake` 各有两种面孔，按格哈希五五开；同 seed 永远同一张斑图。
 * 空地在秋 / 冬各换一套淡色，湖在冬天换成同样两档的冰色。
 *
 * 季节是同一套色的色相变换：秋转暖黄、冬转冷青，明暗顺序不动
 * （草甸仍最浅、林地仍最深）；水在冬天整格换成冰面，不跟着调色相。
 */
import { Color, SRGBColorSpace } from 'three/webgpu'
import type { Terrain } from '@src/game/core/hex/terrain'
import { TERRAIN_COLORS } from '@src/game/core/hex/terrainColors'
import { hash2 } from '@src/game/core/random'
import { isFrozenSeason, type SeasonKind } from '@src/game/core/season'

export { TERRAIN_COLORS } from '@src/game/core/hex/terrainColors'

/** flat 的第二种配色：稍深的浅草色，和底色 50/50 混着铺 */
export const FLAT_EARTH = '#f3fae8'
/** 秋天的两种空地色：带一点暖意的近白，底 / 土两层斑块都留着 */
export const FLAT_AUTUMN = '#fdfbf2'
export const FLAT_EARTH_AUTUMN = '#fbf7e8'
/** 冬天的两种空地色：极淡的冷白，和冬天发冷的地面接上 */
export const FLAT_WINTER = '#f6fbfc'
export const FLAT_EARTH_WINTER = '#eef6f8'
/** 浅水的第二种配色：比底色稍深一档，水面不至于一块死平 */
export const LAKE_DEEPEN = '#70daf2'

/** 冬天的冰面：两档浅水各有冰色，深水一档更蓝 —— 冻上了仍看得见深浅 */
export const LAKE_FROZEN = '#d8edf5'
export const LAKE_FROZEN_DEEPEN = '#c3e1ef'
export const DEEPLAKE_FROZEN = '#a9d3e8'

/** 土黄判定的盐值：换它等于重洗一遍土黄斑块 */
const FLAT_EARTH_SALT = 0x68e31da4
/** 浅水深一档判定的盐值：和土黄那条流分开 */
const LAKE_DEEPEN_SALT = 0x9e3779b1
/** 草甸深一档判定的盐值：和土黄 / 湖水两条流分开 */
const MEADOW_EARTH_SALT = 0x85ebca6b

/** 草甸的第二种配色：稍深的浅草绿，和底色 50/50 混着铺 */
export const MEADOW_EARTH = '#cfe6a4'
export const MEADOW_AUTUMN = '#f6f2c4'
export const MEADOW_EARTH_AUTUMN = '#ece4ac'
export const MEADOW_WINTER = '#eaf4f6'
export const MEADOW_EARTH_WINTER = '#dcebee'

/** 这一格 flat 是不是土黄（按格哈希五五开） */
function isFlatEarth(col: number, row: number, seed: number): boolean {
  return hash2(col, row, seed ^ FLAT_EARTH_SALT) < 0.5
}

/** 这一格 lake 是不是稍深那一档（按格哈希五五开） */
function isLakeDeepen(col: number, row: number, seed: number): boolean {
  return hash2(col, row, seed ^ LAKE_DEEPEN_SALT) < 0.5
}

/** 这一格 meadow 是不是深草绿那一档（按格哈希五五开） */
function isMeadowEarth(col: number, row: number, seed: number): boolean {
  return hash2(col, row, seed ^ MEADOW_EARTH_SALT) < 0.5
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

/** 地面微噪：同一地形色按格哈希 ±2% 明度抖动，破大平面的死平（地图与素材页共用） */
export function groundJitter(col: number, row: number, seed: number): number {
  return 1 + (hash2(col + 7, row + 13, seed ^ 0x5bd1e995) - 0.5) * 0.04
}

export function colorOf(
  terrain: Terrain,
  col: number,
  row: number,
  seed: number,
  season: SeasonKind = 'spring',
): readonly [number, number, number] {
  if (terrain === 'flat') {
    const earth = isFlatEarth(col, row, seed)
    if (season === 'autumn') return rgbOf(earth ? FLAT_EARTH_AUTUMN : FLAT_AUTUMN)
    if (season === 'winter') return rgbOf(earth ? FLAT_EARTH_WINTER : FLAT_WINTER)
    return rgbOf(earth ? FLAT_EARTH : TERRAIN_COLORS.flat)
  }
  // 水：深浅两档的花样照旧，冬天整格换成冰色
  if (terrain === 'lake') {
    const deepen = isLakeDeepen(col, row, seed)
    if (isFrozenSeason(season)) return rgbOf(deepen ? LAKE_FROZEN_DEEPEN : LAKE_FROZEN)
    return rgbOf(deepen ? LAKE_DEEPEN : TERRAIN_COLORS.lake)
  }
  if (terrain === 'deeplake') {
    return rgbOf(isFrozenSeason(season) ? DEEPLAKE_FROZEN : TERRAIN_COLORS.deeplake)
  }
  // 草甸两档斑驳：秋 / 冬各换一套淡色，明暗顺序不动
  if (terrain === 'meadow') {
    const earth = isMeadowEarth(col, row, seed)
    if (season === 'autumn') return rgbOf(earth ? MEADOW_EARTH_AUTUMN : MEADOW_AUTUMN)
    if (season === 'winter') return rgbOf(earth ? MEADOW_EARTH_WINTER : MEADOW_WINTER)
    return rgbOf(earth ? MEADOW_EARTH : TERRAIN_COLORS.meadow)
  }
  const color = seasonalTerrainColor(terrain, season)
  return [color.r, color.g, color.b]
}

/**
 * 两档浅水色的和：湖面材质靠它把一格换到「另一档」。
 * 冻上时换成冰面那一对，翻色才不会翻回水色。
 */
export function lakePairSum(season: SeasonKind = 'spring'): readonly [number, number, number] {
  const frozen = isFrozenSeason(season)
  const shallow = new Color(frozen ? LAKE_FROZEN : TERRAIN_COLORS.lake)
  const deepen = new Color(frozen ? LAKE_FROZEN_DEEPEN : LAKE_DEEPEN)
  return [shallow.r + deepen.r, shallow.g + deepen.g, shallow.b + deepen.b]
}

/** 一季对地面色的变换：只动色相 / 饱和度，明度按 `lift` 往亮里抬 */
interface SeasonGroundShift {
  /** 目标色相（度）；null = 不换色相（春夏就是原色） */
  readonly hue: number | null
  /** 饱和度系数 */
  readonly saturation: number
  /** 明度往 0.97 抬多少（0 = 不动） */
  readonly lift: number
}

/**
 * 四季的地面变换：秋是暖黄（色相 40°、饱和度降一点），
 * 冬是冷青（色相 150°、饱和度压到四成、明度抬六成）。
 */
const SEASON_GROUND_SHIFT: Record<SeasonKind, SeasonGroundShift> = {
  spring: { hue: null, saturation: 1, lift: 0 },
  summer: { hue: null, saturation: 1, lift: 0 },
  autumn: { hue: 40, saturation: 0.85, lift: 0 },
  winter: { hue: 150, saturation: 0.45, lift: 0.6 },
}

/**
 * 石头只跟两成变化：岩床 / 砾石边本来是暖灰，跟着换色相会变成「绿石头」，
 * 季节到了石头还是石头。
 */
const SEASON_GROUND_WEIGHT: Partial<Record<Terrain, number>> = {
  rocky: 0.2,
  gravel: 0.2,
}

/** 换季后地形色的缓存：同一季同一地形只有一个值，一季只算几次（只读，别改返回的对象） */
const seasonColors = new Map<string, Color>()
const hsl = { h: 0, s: 0, l: 0 }

function seasonalTerrainColor(terrain: Terrain, season: SeasonKind): Color {
  const key = `${season}:${terrain}`
  const cached = seasonColors.get(key)
  if (cached !== undefined) return cached

  const color = new Color(TERRAIN_COLORS[terrain])
  const shift = SEASON_GROUND_SHIFT[season]
  if (shift.hue !== null) {
    // HSL 用 sRGB 空间算：明度要和眼睛看到的一致
    color.getHSL(hsl, SRGBColorSpace)
    color.setHSL(
      shift.hue / 360,
      hsl.s * shift.saturation,
      hsl.l + (0.97 - hsl.l) * shift.lift,
      SRGBColorSpace,
    )
    const weight = SEASON_GROUND_WEIGHT[terrain] ?? 1
    if (weight < 1) color.lerp(new Color(TERRAIN_COLORS[terrain]), 1 - weight)
  }
  seasonColors.set(key, color)
  return color
}
