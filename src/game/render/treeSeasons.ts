/**
 * 四季树色：树冠五档色阶 + 树干 + 亮尖顶。
 *
 * 与 `treeModel.ts` 的春季 `TREE_COLORS` 同一套树模型，素材页换季时整棵重建
 * （颜色烘在顶点色里，不靠材质）；春季就是模型原来的那套。
 * `snow` 四季都是 0 —— 雪盖是素材页「冬雪」档的事，那档把冬季色板的 `snow` 提到 1。
 */
import { Color } from 'three/webgpu'
import type { SeasonKind } from '@src/game/core/season'
import { TREE_COLORS, type TreeColors } from '@src/game/models/nature/treeModel'

export const TREE_SEASON_COLORS: Record<SeasonKind, TreeColors> = {
  spring: TREE_COLORS,
  summer: {
    tiers: ['#155a36', '#1d6b3d', '#288044', '#3c9449', '#59a84f'].map((hex) => new Color(hex)),
    trunk: new Color('#64533d'),
    tip: new Color('#9fd060'),
    snow: 0,
  },
  autumn: {
    tiers: ['#9a4a1f', '#b15922', '#c86b29', '#dc8032', '#eb9845'].map((hex) => new Color(hex)),
    trunk: new Color('#6b5942'),
    tip: new Color('#f0bc66'),
    snow: 0,
  },
  // 冬：偏冷的青绿（不带雪，雪是素材页「冬雪」档的事）
  winter: {
    tiers: ['#2f5a54', '#386862', '#447a70', '#528b7d', '#659c8a'].map((hex) => new Color(hex)),
    trunk: new Color('#4f4b43'),
    tip: new Color('#b4d3c6'),
    snow: 0,
  },
}
