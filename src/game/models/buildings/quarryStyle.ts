/**
 * 采石场的布局：后方一顶干活帐篷，门朝 45° 镜头；码好的石料垛在右前、待劈的岩块在左前、
 * 碎石堆在正前偏左，木栏只拦左右两侧，三棵松贴着栏边站。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：帐篷半径 0.38、高 0.9；家当按四宫格视线沿轴摆，
 * 门前那条 45° 的路留空，四个方位看过去都不叠。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：居中偏后，门朝 45° 镜头；`work3` 档 —— 最宽门洞，石料从这里进出 */
export const TENT: TentShape = {
  x: 0,
  z: -0.18,
  radius: 0.38,
  height: 0.9,
  sides: 12,
  poles: 6,
  yaw: -0.45,
}

/**
 * 采石场这顶帐篷的配色：帆布仍是奶白，裙边与两道腰带换成石头灰 ——
 * 这座一格地上没有绿，点缀色就从它脚下的砾石里取。
 */
export const QUARRY_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#9aa8b6'),
  canvasDeep: new Color('#6f7d8c'),
  trim: new Color('#ffe0a0'),
  band: new Color('#4d6378'),
  rope: PALETTE.rope,
})

/** 木栏：左右各一段，正面与背面开口 */
export const FENCE = {
  radius: 0.82,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 4 },
    { from: -35, to: 35, posts: 4 },
  ],
} satisfies FenceShape

/** 一块凿好的方石：中心、长宽高、绕 y 转多少、离地多高（叠上去的给 `y`） */
export interface BlockSpot {
  readonly x: number
  readonly z: number
  readonly w: number
  readonly h: number
  readonly d: number
  readonly yaw: number
  readonly y: number
  /** 顶面要不要压一层新断面：只有最上面那层看得见，中间层省掉 */
  readonly cap?: boolean
}

/**
 * 石料垛：小方石一层层垒起来 —— 三块打底、两层三块、两块收窄、一块压顶。
 * 每块只有 0.12 宽，近看数得清是一块块码的，不是一整块石头凿出来的。
 */
export const BLOCKS: readonly BlockSpot[] = [
  { x: -0.422, z: 0.545, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0 },
  { x: -0.3, z: 0.5, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0 },
  { x: -0.178, z: 0.455, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0 },
  { x: -0.422, z: 0.545, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0.076 },
  { x: -0.3, z: 0.5, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0.076 },
  { x: -0.178, z: 0.455, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0.076 },
  { x: -0.361, z: 0.522, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0.152 },
  { x: -0.239, z: 0.478, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0.152 },
  { x: -0.3, z: 0.5, w: 0.115, h: 0.07, d: 0.09, yaw: -0.35, y: 0.228 },
  { x: 0.6, z: 0.08, w: 0.1, h: 0.06, d: 0.085, yaw: 0.75, y: 0 },
  { x: 0.64, z: -0.1, w: 0.095, h: 0.055, d: 0.08, yaw: 0.2, y: 0 },
]

/** 待劈的岩块：左前一整块，顶上一个裂面、三枚楔子还嵌在缝里 */
export const BOULDER = { x: -0.5, z: -0.15, radius: 0.135, height: 0.17 } as const

/** 嵌在岩缝里的楔子：位置与朝向 */
export const WEDGES: readonly { readonly x: number; readonly z: number; readonly yaw: number }[] = [
  { x: -0.53, z: -0.17, yaw: 0.2 },
  { x: -0.49, z: -0.13, yaw: 0.5 },
  { x: -0.46, z: -0.1, yaw: 0.9 },
]

/** 碎石：中心、半径、高、色档（0 石皮 / 1 石肉 / 2 深石） */
export interface RubbleSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
  readonly tone: 0 | 1 | 2
}

/** 碎石堆：凿下来的边角料堆在正前偏左 */
export const RUBBLE: readonly RubbleSpot[] = [
  { x: -0.04, z: 0.68, radius: 0.055, height: 0.045, tone: 0 },
  { x: 0.05, z: 0.7, radius: 0.04, height: 0.034, tone: 1 },
  { x: -0.12, z: 0.7, radius: 0.038, height: 0.03, tone: 2 },
  { x: -0.02, z: 0.74, radius: 0.032, height: 0.026, tone: 0 },
  { x: -0.09, z: 0.74, radius: 0.028, height: 0.022, tone: 1 },
  { x: 0.1, z: 0.65, radius: 0.026, height: 0.02, tone: 2 },
  { x: -0.17, z: 0.64, radius: 0.024, height: 0.018, tone: 0 },
  { x: 0.02, z: 0.62, radius: 0.03, height: 0.024, tone: 0 },
  { x: -0.14, z: 0.62, radius: 0.028, height: 0.022, tone: 2 },
  { x: 0.06, z: 0.6, radius: 0.03, height: 0.024, tone: 1 },
  { x: -0.2, z: 0.68, radius: 0.026, height: 0.02, tone: 0 },
  { x: 0.12, z: 0.68, radius: 0.028, height: 0.022, tone: 0 },
  { x: -0.24, z: 0.62, radius: 0.024, height: 0.018, tone: 1 },
]

/**
 * 场边的三棵松：左后、右后、左前，只贴栏边站 —— 全部比帐篷矮一截。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.56,
    z: -0.48,
    scale: 0.48,
    yaw: 0.8,
    tone: 0,
    variant: 1,
    bendX: 0.02,
    bendZ: -0.015,
    swayPhase: 0.6,
    swayAmp: 0.04,
    swayRate: 2.3,
  },
  {
    x: 0.54,
    z: -0.52,
    scale: 0.42,
    yaw: 2.3,
    tone: 1,
    variant: 0,
    bendX: -0.018,
    bendZ: 0.012,
    swayPhase: 1.7,
    swayAmp: 0.035,
    swayRate: 2.6,
  },
  {
    x: -0.68,
    z: 0.34,
    scale: 0.32,
    yaw: 3.7,
    tone: 1,
    variant: 1,
    bendX: 0.03,
    bendZ: 0.02,
    swayPhase: 4.2,
    swayAmp: 0.05,
    swayRate: 2.2,
  },
]
