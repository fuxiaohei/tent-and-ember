/**
 * 采土场的布局：后方一顶干活帐篷，门朝 45° 镜头；挖出来的黏土垛码在左前、
 * 晒泥架立在右前、两只藤筐一只在垛边一只在架下，一把铲斜靠在土垛上，
 * 木栏只拦左右两侧，三棵松贴栏站着。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：帐篷半径 0.37、高 0.88；家当按四宫格视线沿轴摆，
 * 门前那条 45° 的路留空，四个方位看过去都不叠。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：居中偏后，门朝 45° 镜头；`work3` 档 —— 最宽门洞，土筐从这里进出 */
export const TENT: TentShape = {
  x: 0,
  z: -0.18,
  radius: 0.37,
  height: 0.88,
  sides: 12,
  poles: 6,
  yaw: -0.45,
}

/**
 * 采土场这顶帐篷的配色：帆布仍是奶白，裙边与两道腰带换成黏土的暖赭 ——
 * 这座的点缀色从它挖的土里取，跟采石场的石头灰正好一对。
 */
export const CLAY_PIT_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#c08d68'),
  canvasDeep: new Color('#a06b47'),
  trim: new Color('#f5e8cf'),
  band: new Color('#b9784f'),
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

/** 一块挖出来的黏土坷垃：中心、半径、高、土色档（0–3，见 `depositModel.CLAY_COLORS`） */
export interface ClayLumpSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
  readonly tone: 0 | 1 | 2 | 3
}

/**
 * 黏土垛：挖出来的坷垃堆在左前 —— 四块打底、两块收窄、一块压顶，
 * 深浅错开，垛才看得出是一块块堆上去的。
 */
export const CLAY_LUMPS: readonly ClayLumpSpot[] = [
  { x: -0.36, z: 0.5, radius: 0.11, height: 0.08, tone: 1 },
  { x: -0.22, z: 0.44, radius: 0.1, height: 0.075, tone: 2 },
  { x: -0.46, z: 0.38, radius: 0.095, height: 0.07, tone: 0 },
  { x: -0.3, z: 0.34, radius: 0.1, height: 0.072, tone: 3 },
  { x: -0.33, z: 0.44, radius: 0.095, height: 0.145, tone: 0 },
  { x: -0.43, z: 0.46, radius: 0.085, height: 0.13, tone: 2 },
  { x: -0.36, z: 0.42, radius: 0.075, height: 0.21, tone: 1 },
]

/** 土渣：垛边撒着的小坷垃与碎屑，挖土时带下来的，只做剪影 */
export const CRUMBS: readonly ClayLumpSpot[] = [
  { x: -0.14, z: 0.58, radius: 0.045, height: 0.032, tone: 0 },
  { x: -0.24, z: 0.66, radius: 0.036, height: 0.026, tone: 2 },
  { x: -0.44, z: 0.62, radius: 0.04, height: 0.03, tone: 1 },
  { x: -0.56, z: 0.52, radius: 0.032, height: 0.024, tone: 3 },
  { x: -0.62, z: 0.42, radius: 0.038, height: 0.028, tone: 0 },
  { x: -0.18, z: 0.36, radius: 0.03, height: 0.022, tone: 1 },
  { x: -0.5, z: 0.28, radius: 0.034, height: 0.025, tone: 2 },
  { x: -0.28, z: 0.6, radius: 0.028, height: 0.02, tone: 3 },
  { x: -0.52, z: 0.58, radius: 0.03, height: 0.022, tone: 1 },
  { x: -0.38, z: 0.68, radius: 0.032, height: 0.024, tone: 0 },
]

/** 晒泥架：立在右前，架上摊着切好的泥板 —— 位置、朝向、宽与高 */
export const RACK = { x: 0.54, z: -0.06, yaw: -0.35, width: 0.36, height: 0.3 } as const

/** 架上的泥板：中心、宽高厚、绕 y 转多少、放在哪根杆上（0 下杆 / 1 上杆） */
export interface SlabSpot {
  readonly x: number
  readonly z: number
  readonly w: number
  readonly h: number
  readonly d: number
  readonly yaw: number
  readonly tier: 0 | 1
}

/** 泥板：上杆三块、下杆两块，宽窄厚薄各差一点，摊开才晾得干 */
export const SLABS: readonly SlabSpot[] = [
  { x: 0.44, z: -0.12, w: 0.1, h: 0.016, d: 0.07, yaw: -0.2, tier: 1 },
  { x: 0.55, z: -0.07, w: 0.09, h: 0.015, d: 0.065, yaw: -0.45, tier: 1 },
  { x: 0.65, z: -0.02, w: 0.095, h: 0.016, d: 0.068, yaw: -0.3, tier: 1 },
  { x: 0.47, z: -0.1, w: 0.085, h: 0.014, d: 0.06, yaw: -0.55, tier: 0 },
  { x: 0.61, z: -0.03, w: 0.09, h: 0.014, d: 0.062, yaw: -0.15, tier: 0 },
]

/** 一只藤筐：中心、半径、高 */
export interface BasketSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
}

/** 藤筐：一只在土垛边、一只在晒泥架下，筐里各露两块土坷垃 */
export const BASKETS: readonly BasketSpot[] = [
  { x: -0.58, z: 0.24, radius: 0.075, height: 0.11 },
  { x: 0.3, z: -0.3, radius: 0.075, height: 0.11 },
]

/** 铲：斜靠在土垛上，柄头朝上、铲头插进坷垃缝里 */
export const SHOVEL = {
  from: [-0.16, 0.32] as const,
  to: [-0.28, 0.44] as const,
  topY: 0.36,
  bottomY: 0.12,
}

/**
 * 场边的三棵松：贴栏边站 —— 全部比帐篷矮一截，
 * 采土场自家的摆位（左后一棵最大、右后次之、左中最小），不与采石场、采矿场重复。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.66,
    z: -0.36,
    scale: 0.52,
    yaw: 1.1,
    tone: 1,
    variant: 0,
    bendX: -0.022,
    bendZ: 0.015,
    swayPhase: 2.4,
    swayAmp: 0.035,
    swayRate: 2.5,
  },
  {
    x: 0.38,
    z: -0.62,
    scale: 0.38,
    yaw: 2.7,
    tone: 0,
    variant: 1,
    bendX: 0.025,
    bendZ: -0.01,
    swayPhase: 0.9,
    swayAmp: 0.045,
    swayRate: 2.1,
  },
  {
    x: -0.72,
    z: -0.02,
    scale: 0.3,
    yaw: 4.1,
    tone: 1,
    variant: 1,
    bendX: -0.015,
    bendZ: 0.02,
    swayPhase: 3.3,
    swayAmp: 0.05,
    swayRate: 2.4,
  },
]
