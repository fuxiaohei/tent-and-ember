/**
 * 居住营地的布局：后侧一顶家常帐篷住人，左前一顶小帐给孩子；右前拉一根晾衣绳，
 * 水桶靠右栏、长凳摆在两顶帐篷之间；木栏只拦左右两侧，三棵松贴在栏外。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：主帐半径 0.36、高 0.86，小帐半径 0.19、高 0.47 ——
 * 小帐不到主帐的六成，一眼分得出谁是主家。家当按四宫格视线沿轴摆，门前 45° 那条路留空。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 主帐：`home` 档 —— 两道腰带、一道花边、两根门框杆，门朝 45° 镜头 */
export const TENT: TentShape = {
  x: 0,
  z: -0.18,
  radius: 0.36,
  height: 0.86,
  sides: 12,
  poles: 6,
  yaw: -0.45,
}

/** 小帐：`mini` 档 —— 一道细腰带、宽门洞，门朝正前偏左 */
export const SMALL_TENT: TentShape = {
  x: -0.45,
  z: 0.3,
  radius: 0.19,
  height: 0.47,
  sides: 10,
  poles: 4,
  yaw: 0.55,
}

/** 木栏：左右各一段，正面与背面开口 */
export const FENCE = {
  radius: 0.8,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 4 },
    { from: -35, to: 35, posts: 4 },
  ],
} satisfies FenceShape

/**
 * 晾衣绳：三条毛巾沿右栏晾，靠门的一条短些。
 */
export const LINE = {
  from: { x: 0.45, z: 0.3 },
  to: { x: 0.68, z: -0.12 },
  height: 0.34,
  cloths: [
    { t: 0.19, length: 0.115, color: PALETTE.trim, stripe: PALETTE.band },
    { t: 0.5, length: 0.18, color: PALETTE.band, stripe: PALETTE.trim },
    { t: 0.81, length: 0.145, color: PALETTE.water, stripe: PALETTE.trim },
  ],
} as const

/** 水桶：靠右栏一只，桶口一圈水 */
export const BARREL = { x: 0.58, z: 0.48, radius: 0.07, height: 0.19 } as const

/** 长凳：灶边一张矮凳，正对火塘 */
export const BENCH = { x: 0.24, z: 0.52, yaw: -1.68, width: 0.24 } as const

/** 火塘：围石、一圈泥地、三根柴 */
export const HEARTH = { x: -0.12, z: 0.56, radius: 0.17 } as const

/**
 * 栏外三棵松：左后、右后、正后偏左 —— 全部比主帐矮一截。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.56,
    z: -0.5,
    scale: 0.46,
    yaw: 0.7,
    tone: 0,
    variant: 1,
    bendX: 0.02,
    bendZ: -0.015,
    swayPhase: 0.6,
    swayAmp: 0.04,
    swayRate: 2.3,
  },
  {
    x: 0.56,
    z: -0.52,
    scale: 0.4,
    yaw: 2.1,
    tone: 1,
    variant: 0,
    bendX: -0.018,
    bendZ: 0.012,
    swayPhase: 1.8,
    swayAmp: 0.035,
    swayRate: 2.6,
  },
  {
    x: -0.18,
    z: -0.66,
    scale: 0.3,
    yaw: 3.8,
    tone: 1,
    variant: 1,
    bendX: 0.03,
    bendZ: 0.02,
    swayPhase: 4.2,
    swayAmp: 0.05,
    swayRate: 2.2,
  },
]

/**
 * 主帐与小帐共用洗旧的暖灰麻布、灰绿拼片和赤陶织带。
 */
export const RESIDENCE_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#f7e6c4'),
  canvasShade: new Color('#e8c894'),
  canvasDeep: new Color('#cf9e6a'),
  accent: [new Color('#e06a3f'), new Color('#68a8a0')],
  trim: new Color('#ffe3a0'),
  band: new Color('#bf4a2c'),
  rope: PALETTE.rope,
})
