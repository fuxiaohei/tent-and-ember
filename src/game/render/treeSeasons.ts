/**
 * 四季树色：树冠五档色阶 + 树干 + 亮尖顶。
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
  // 冬：偏冷的青绿（不带雪）
  winter: {
    tiers: ['#2f5a54', '#386862', '#447a70', '#528b7d', '#659c8a'].map((hex) => new Color(hex)),
    trunk: new Color('#4f4b43'),
    tip: new Color('#b4d3c6'),
    snow: 0,
  },
}
