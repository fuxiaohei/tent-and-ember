/**
 * 地形素材配色：草 / 花 / 苔 / 石 / 泥 / 雪按「角色」分色，四季各一套。
 *
 * 样张里的部件按角色取色：地面底色、草叶、花瓣各司其职；换季只换这份色板、
 * 雪盖只提 `snow` 强度，几何不重建（颜色烘在顶点色里）。
 * 顶点色按线性工作空间提交（sRGB 十六进制先走 `Color` 转一次）。
 */
import { Color } from 'three/webgpu'
import type { SeasonKind } from '@src/game/core/season'
import { PALETTE } from '@src/game/models/kit/palette'

/** 一张地形素材用到的颜色 */
export interface TerrainTileColors {
  /** 草叶的根色与尖色 */
  readonly blade: Color
  readonly bladeTip: Color
  /** 花瓣的几档颜色与花心 */
  readonly petals: readonly Color[]
  readonly flowerCore: Color
  /** 泥土：侧壁、土块与落叶层 */
  readonly soil: Color
  readonly soilDark: Color
  /** 石面、石缝与苔 */
  readonly stone: Color
  readonly stoneDark: Color
  readonly moss: Color
  /** 干草、枯叶与松针 */
  readonly straw: Color
  /** 蘑菇伞面与伞柄 */
  readonly cap: Color
  readonly stem: Color
  /** 雪盖强度 0~1：地面、石顶、草尖往雪色描的份额 */
  readonly snow: number
}

const PETALS_SPRING = ['#fff4e0', '#f5c83a', '#ee7f9a', '#a98fe8'].map((hex) => new Color(hex))

/** 四季的地形素材色板：春花、夏深、秋枯、冬冷；雪盖是「冬雪」档的事 */
export const TERRAIN_TILE_SEASON_COLORS: Record<SeasonKind, TerrainTileColors> = {
  spring: {
    blade: new Color('#6fae45'),
    bladeTip: new Color('#c9e268'),
    petals: PETALS_SPRING,
    flowerCore: new Color('#f0a32e'),
    soil: PALETTE.dirt,
    soilDark: PALETTE.soilDark,
    stone: PALETTE.stone,
    stoneDark: PALETTE.stoneDark,
    moss: new Color('#6f9f48'),
    straw: PALETTE.wheatStalk,
    cap: PALETTE.fruit,
    stem: new Color('#e8dcc2'),
    snow: 0,
  },
  summer: {
    blade: new Color('#5f9e3f'),
    bladeTip: new Color('#b8d867'),
    petals: PETALS_SPRING,
    flowerCore: new Color('#f0a32e'),
    soil: new Color('#c2a878'),
    soilDark: new Color('#a28559'),
    stone: PALETTE.stone,
    stoneDark: PALETTE.stoneDark,
    moss: new Color('#5f923f'),
    straw: new Color('#c3a14c'),
    cap: PALETTE.fruit,
    stem: new Color('#e2d5b8'),
    snow: 0,
  },
  autumn: {
    blade: new Color('#c3a14c'),
    bladeTip: new Color('#ebcd7c'),
    petals: ['#f5ecd2', '#eaa22f', '#d0702c', '#c99ac0'].map((hex) => new Color(hex)),
    flowerCore: new Color('#c08628'),
    soil: new Color('#bb9c72'),
    soilDark: new Color('#9d7f58'),
    stone: PALETTE.stone,
    stoneDark: PALETTE.stoneDark,
    moss: new Color('#a39440'),
    straw: new Color('#d6b46a'),
    cap: new Color('#b06a3c'),
    stem: new Color('#d9c9a4'),
    snow: 0,
  },
  winter: {
    blade: new Color('#a8b8a2'),
    bladeTip: new Color('#d4dfd0'),
    petals: ['#e6e2d8', '#d9c98e', '#cf9a9a', '#b3a8c9'].map((hex) => new Color(hex)),
    flowerCore: new Color('#b9a274'),
    soil: new Color('#b3a68c'),
    soilDark: new Color('#968a72'),
    stone: PALETTE.stone,
    stoneDark: PALETTE.stoneDark,
    moss: new Color('#8fa189'),
    straw: new Color('#c3bda6'),
    cap: new Color('#a5746a'),
    stem: new Color('#d5cbb4'),
    snow: 0,
  },
}

/** 当季色板：`snow` 是雪盖档（素材页的「冬雪」用），只提雪盖强度 */
export function terrainTileColorsOf(season: SeasonKind, snow: boolean): TerrainTileColors {
  const palette = TERRAIN_TILE_SEASON_COLORS[season]
  return snow ? { ...palette, snow: 1 } : palette
}
