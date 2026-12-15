/**
 * 四季树色：树冠五档色阶 + 树干 + 亮尖顶。
 *
 * 与 `treeModel.ts` 的春季 `TREE_COLORS` 同一套树模型，素材页换季时整棵重建
 * （颜色烘在顶点色里，不靠材质）；春季就是模型原来的那套。
 * `snow` 四季都是 0 —— 雪盖是素材页「冬雪」档的事，那档把冬季色板的 `snow` 提到 1。
 */
import { Color } from 'three/webgpu'
import type { SeasonKind } from '@src/game/core/season'
import type { TreeColors } from '@src/game/models/nature/treeModel'

export const TREE_SEASON_COLORS: Record<SeasonKind, TreeColors> = {
  spring: {
    tiers: ['#3f6b45', '#4a7b4e', '#568a54', '#63965c', '#6f9f63'].map((hex) => new Color(hex)),
    trunk: new Color('#6b5942'),
    tip: new Color('#a8c983'),
    snow: 0,
  },
  summer: {
    tiers: ['#2f5b3d', '#386a44', '#42794b', '#4d8552', '#5a9160'].map((hex) => new Color(hex)),
    trunk: new Color('#64533d'),
    tip: new Color('#93bd70'),
    snow: 0,
  },
  autumn: {
    tiers: ['#8a4a2a', '#a45a2f', '#b96b36', '#c97d3f', '#d6924b'].map((hex) => new Color(hex)),
    trunk: new Color('#6b5942'),
    tip: new Color('#e2b06a'),
    snow: 0,
  },
  // 冬：偏冷的青绿（不带雪，雪是素材页「冬雪」档的事）
  winter: {
    tiers: ['#3c5a53', '#456660', '#4e7269', '#587d72', '#648a7d'].map((hex) => new Color(hex)),
    trunk: new Color('#4f4b43'),
    tip: new Color('#a7c2b4'),
    snow: 0,
  },
}
