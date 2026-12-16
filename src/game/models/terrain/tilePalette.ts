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
  /** 地面底色与斑驳深档（草地类；泥地 / 石面直接用 `soil` / `stone` 那两组） */
  readonly ground: Color
  readonly groundDeep: Color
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
  /** 石屑 / 沙尘的地面（碎石地的底色） */
  readonly dust: Color
  readonly moss: Color
  /** 干草、枯叶与松针 */
  readonly straw: Color
  /** 蘑菇伞面与伞柄 */
  readonly cap: Color
  readonly stem: Color
  /** 雪盖强度 0~1：地面、石顶、草尖往雪色描的份额 */
  readonly snow: number
}

const PETALS_SPRING = ['#f6f1e7', '#f0c94c', '#e88a9c', '#b7a5e0'].map((hex) => new Color(hex))

/** 四季的地形素材色板：春花、夏深、秋枯、冬冷；雪盖是「冬雪」档的事 */
export const TERRAIN_TILE_SEASON_COLORS: Record<SeasonKind, TerrainTileColors> = {
  spring: {
    ground: new Color('#9ec87f'),
    groundDeep: new Color('#83b268'),
    blade: new Color('#7aa95a'),
    bladeTip: new Color('#b6d688'),
    petals: PETALS_SPRING,
    flowerCore: new Color('#e8a13c'),
    soil: PALETTE.dirt,
    soilDark: PALETTE.soilDark,
    stone: PALETTE.stone,
    stoneDark: PALETTE.stoneDark,
    dust: new Color('#cfc2a4'),
    moss: new Color('#7fa05c'),
    straw: PALETTE.wheatStalk,
    cap: PALETTE.fruit,
    stem: new Color('#e8dcc2'),
    snow: 0,
  },
  summer: {
    ground: new Color('#8cbf6e'),
    groundDeep: new Color('#74a85b'),
    blade: new Color('#6b9c4f'),
    bladeTip: new Color('#a4c877'),
    petals: PETALS_SPRING,
    flowerCore: new Color('#e8a13c'),
    soil: new Color('#c2ac82'),
    soilDark: new Color('#a2895f'),
    stone: PALETTE.stone,
    stoneDark: PALETTE.stoneDark,
    dust: new Color('#c8ba97'),
    moss: new Color('#6f9450'),
    straw: new Color('#bfa45c'),
    cap: PALETTE.fruit,
    stem: new Color('#e2d5b8'),
    snow: 0,
  },
  autumn: {
    ground: new Color('#cbb27a'),
    groundDeep: new Color('#b69c62'),
    blade: new Color('#b89f5e'),
    bladeTip: new Color('#e0c583'),
    petals: ['#efe7d2', '#e0a63c', '#c97d3f', '#c9a8c0'].map((hex) => new Color(hex)),
    flowerCore: new Color('#b1863a'),
    soil: new Color('#bb9c72'),
    soilDark: new Color('#9d7f58'),
    stone: PALETTE.stone,
    stoneDark: PALETTE.stoneDark,
    dust: new Color('#cbbd9c'),
    moss: new Color('#97934f'),
    straw: new Color('#d6b46a'),
    cap: new Color('#b06a3c'),
    stem: new Color('#d9c9a4'),
    snow: 0,
  },
  winter: {
    ground: new Color('#c7d2c4'),
    groundDeep: new Color('#b0bfae'),
    blade: new Color('#a8b8a2'),
    bladeTip: new Color('#d4dfd0'),
    petals: ['#e6e2d8', '#d9c98e', '#cf9a9a', '#b3a8c9'].map((hex) => new Color(hex)),
    flowerCore: new Color('#b9a274'),
    soil: new Color('#b3a68c'),
    soilDark: new Color('#968a72'),
    stone: PALETTE.stone,
    stoneDark: PALETTE.stoneDark,
    dust: new Color('#c6c4b8'),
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
