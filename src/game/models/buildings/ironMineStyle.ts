/**
 * 采矿场的布局：后方一顶干活帐篷，门朝 45° 镜头；挖出来的铁矿石垛码在左前、
 * 木矿架立在右前（吊绳下挂着一只矿桶），一只藤筐在垛边装着矿石，一把鹤嘴锄
 * 斜靠在矿垛上，木栏只拦左右两侧，三棵松贴栏站着。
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

/** 帐篷：居中偏后，门朝 45° 镜头；`work3` 档 —— 最宽门洞，矿桶从这里进出 */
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
 * 采矿场这顶帐篷的配色：帆布仍是奶白，两道腰带换成矿石的铜金属色 ——
 * 这座的点缀色从它挖的矿里取，跟采石场的石头灰、采土场的暖赭一家。
 */
export const IRON_MINE_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#8fa2b4'),
  canvasDeep: new Color('#647a8f'),
  trim: new Color('#ffcf88'),
  band: new Color('#b9542a'),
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

/** 一块挖出来的铁矿石：中心、半径、高、矿色档（0–3，见 `depositModel.IRON_COLORS`） */
export interface OreLumpSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
  readonly tone: 0 | 1 | 2 | 3
}

/**
 * 铁矿石垛：挖出来的矿石码在左前 —— 四块打底、两块收窄、一块压顶，
 * 灰金属与铜金属交错，垛才看得出是一块块矿石堆上去的。
 */
export const ORE_LUMPS: readonly OreLumpSpot[] = [
  { x: -0.36, z: 0.5, radius: 0.115, height: 0.085, tone: 0 },
  { x: -0.22, z: 0.44, radius: 0.105, height: 0.08, tone: 1 },
  { x: -0.46, z: 0.38, radius: 0.1, height: 0.075, tone: 2 },
  { x: -0.3, z: 0.34, radius: 0.105, height: 0.077, tone: 3 },
  { x: -0.33, z: 0.44, radius: 0.1, height: 0.15, tone: 1 },
  { x: -0.43, z: 0.46, radius: 0.09, height: 0.135, tone: 0 },
  { x: -0.36, z: 0.42, radius: 0.08, height: 0.215, tone: 2 },
]

/** 矿渣：垛边与矿架脚下撒着的小碎石，挖矿时带下来的，只做剪影 */
export const CRUMBS: readonly OreLumpSpot[] = [
  { x: -0.14, z: 0.58, radius: 0.045, height: 0.032, tone: 2 },
  { x: -0.24, z: 0.66, radius: 0.036, height: 0.026, tone: 0 },
  { x: -0.44, z: 0.62, radius: 0.04, height: 0.03, tone: 3 },
  { x: -0.56, z: 0.52, radius: 0.032, height: 0.024, tone: 1 },
  { x: -0.62, z: 0.42, radius: 0.038, height: 0.028, tone: 2 },
  { x: -0.18, z: 0.36, radius: 0.03, height: 0.022, tone: 0 },
  { x: -0.5, z: 0.28, radius: 0.034, height: 0.025, tone: 3 },
  { x: -0.28, z: 0.6, radius: 0.028, height: 0.02, tone: 1 },
  { x: -0.52, z: 0.58, radius: 0.03, height: 0.022, tone: 0 },
  { x: -0.38, z: 0.68, radius: 0.032, height: 0.024, tone: 2 },
  { x: 0.22, z: -0.32, radius: 0.032, height: 0.024, tone: 1 },
  { x: 0.06, z: -0.5, radius: 0.03, height: 0.022, tone: 2 },
  { x: 0.64, z: -0.3, radius: 0.036, height: 0.026, tone: 0 },
  { x: -0.12, z: -0.42, radius: 0.028, height: 0.02, tone: 3 },
  { x: 0.7, z: -0.12, radius: 0.03, height: 0.022, tone: 2 },
]

/**
 * 木矿架：立在右前 —— 两根斜腿撑一根顶梁，吊绳挂着一只矿桶。
 * 位置、朝向、宽与高。
 */
export const GANTRY = { x: 0.48, z: -0.02, yaw: -0.35, width: 0.32, height: 0.46 } as const

/** 一只藤筐：中心、半径、高 */
export interface BasketSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
}

/** 藤筐：在矿垛边，筐里露两块矿石 */
export const BASKET: BasketSpot = { x: -0.58, z: 0.22, radius: 0.075, height: 0.11 }

/** 鹤嘴锄：斜靠在矿垛上，柄头朝上、镐头插进矿石缝里 */
export const PICK = {
  from: [-0.14, 0.3] as const,
  to: [-0.26, 0.42] as const,
  topY: 0.38,
  bottomY: 0.12,
}

/**
 * 场边的三棵松：贴栏边站 —— 全部比帐篷矮一截，
 * 采矿场自家的摆位（右后一棵最大、左中次之、左后最小），不与采石场、采土场重复。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.5,
    z: -0.58,
    scale: 0.34,
    yaw: 1.9,
    tone: 0,
    variant: 1,
    bendX: 0.018,
    bendZ: -0.012,
    swayPhase: 1.2,
    swayAmp: 0.042,
    swayRate: 2.2,
  },
  {
    x: 0.66,
    z: -0.42,
    scale: 0.5,
    yaw: 0.4,
    tone: 1,
    variant: 0,
    bendX: -0.02,
    bendZ: 0.014,
    swayPhase: 3.8,
    swayAmp: 0.032,
    swayRate: 2.5,
  },
  {
    x: -0.78,
    z: 0.02,
    scale: 0.42,
    yaw: 5.2,
    tone: 1,
    variant: 1,
    bendX: 0.024,
    bendZ: 0.018,
    swayPhase: 5.1,
    swayAmp: 0.048,
    swayRate: 2.3,
  },
]
