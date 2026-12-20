/**
 * 伐木场升级（植树）的布局：主格原样就是伐木场 —— 帐篷 / 木栏 / 锯棚 / 原木垛全按
 * `lumberCampStyle.ts` 的数摆，一格不变；隔壁那格是补种的院子：一张两行的育苗床、一张拌土的案子、
 * 一捆等着下地的树苗、一只水桶、一个支着三根桩的定植坑。
 *
 * 院子的栏从两格公共边的上角起，绕过附属格的西北、东北、东沿、东南，围成朝主格敞口的院子 ——
 * 主格那道栏的收头与它隔开一小段，那就是院门。折线画法与大营同一份（`kit/fence.ts`）。
 * 敞口边上就是育苗床 —— 从伐木场这头看过去，先看见苗。
 *
 * 院里的树排成一条长势：床里的苗、定植的幼树、长成的小松。
 *
 * 数值只写一份；构件画法在 `timberCampModel.ts`，共用图元在 `kit/`。
 */
import { Color } from 'three/webgpu'
import { LUMBER_TENT, type GroundPatch } from './lumberCampStyle'
import { TILE_STEP_X } from '@src/game/models/kit/geometry'
import type { FenceLineShape } from '@src/game/models/kit/fence'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/**
 * 主格那顶帐篷的配色：跟伐木场同一个做法（奶白帆布 + 绿裙边 + 绿腰带），
 * 但绿压得更深一档 —— 两座挨着摆也认得出这一格是「已经在种树」的那座。
 */
export const TIMBER_TENT: TentFabric = tentFabricOf({
  ...LUMBER_TENT,
  canvasShade: new Color('#7ec695'),
  canvasDeep: new Color('#265d4b'),
  band: new Color('#166b56'),
})

/** 隔壁那格的格心：主格是格心原点 */
export const ANNEX_X = TILE_STEP_X

/**
 * 院子的栏：从两格公共边的上角起，贴附属格的西北 → 东北 → 东沿 → 东南走，
 * 在近角收头。主格那头的栏照旧（`lumberCampStyle.FENCE`），两条中间留一道开口当院门。
 */
export const YARD_FENCE = {
  points: [
    { x: 0.866, z: -0.44 },
    { x: ANNEX_X, z: -0.94 },
    { x: 2.54, z: -0.47 },
    { x: 2.54, z: 0.47 },
    { x: ANNEX_X, z: 0.94 },
  ],
  posts: 4,
  height: 0.18,
} satisfies FenceLineShape

/** 育苗床：一圈矮木框、框里翻过的土，土上两行六株苗 */
export const BED = {
  x: ANNEX_X - 0.269,
  z: 0.26,
  yaw: -0.32,
  length: 0.622,
  width: 0.348,
} as const

/** 拌土的案子：四条腿、一块台面，台面上一盘湿土插着三株苗，另一头一只装土的木箱 */
export const BENCH = {
  x: ANNEX_X - 0.191,
  z: -0.385,
  yaw: -0.58,
  width: 0.486,
  depth: 0.26,
  height: 0.235,
} as const

/** 根部扎紧，顶梢向后栏散开。 */
export const BUNDLE = {
  x: ANNEX_X + 0.435,
  z: -0.131,
  yaw: -0.55,
  count: 5,
  height: 0.359,
  lean: 0.105,
} as const

/** 水桶：定植完要浇的那一桶，摆在案子与定植坑之间 */
export const BARREL = { x: ANNEX_X + 0.13, z: -0.068, radius: 0.117, height: 0.2 } as const

/** 定植坑：坑里一棵刚栽下的幼树，坑外三根桩撑着，挖出来的土堆在坑边 */
export const PIT = {
  x: ANNEX_X + 0.332,
  z: 0.375,
  radius: 0.204,
  stakeHeight: 0.28,
} as const

/** 苗床边插一把铲子。 */
export const SPADE = { x: ANNEX_X - 0.72, z: 0.245, yaw: -0.61 } as const

/**
 * 院里的地：床、案子、苗捆、水桶各压一块土；门口那两块是从主格走进来的一路。
 * 土只压在家当脚下，空地留着草 —— 院子是踩出来的，不是铺出来的。
 */
export const YARD_GROUND: readonly GroundPatch[] = [
  { x: BED.x, z: BED.z, radius: 0.28, bias: 1, seed: 12 },
  { x: BENCH.x, z: BENCH.z, radius: 0.26, bias: 1, seed: 3 },
  { x: BUNDLE.x, z: BUNDLE.z, radius: 0.14, bias: 0.96, seed: 5 },
  { x: BARREL.x, z: BARREL.z, radius: 0.11, bias: 0.96, seed: 7 },
  { x: ANNEX_X - 0.8, z: 0.104, radius: 0.095, bias: 1, seed: 21 },
  { x: ANNEX_X - 0.691, z: 0.063, radius: 0.074, bias: 0.99, seed: 23 },
]

/** 地上散着的一小块：土块、石头都用它 */
export interface ScatterSpot {
  readonly x: number
  readonly z: number
  readonly size: number
}

/** 床边翻出来的土块：土没拍碎，堆在床沿 */
export const CLODS: readonly ScatterSpot[] = [
  { x: BED.x + 0.026, z: BED.z + 0.244, size: 0.038 },
  { x: BED.x + 0.107, z: BED.z + 0.219, size: 0.031 },
  { x: BED.x + 0.233, z: BED.z + 0.169, size: 0.042 },
]

/**
 * 院里的树：左边一棵长成的松、后头一棵更小的、定植坑里那棵刚栽下的。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const YARD_TREES: readonly TreeItem[] = [
  {
    x: ANNEX_X - 0.667,
    z: -0.181,
    scale: 0.56,
    yaw: 0.9,
    tone: 1,
    variant: 0,
    bendX: 0.02,
    bendZ: -0.015,
    swayPhase: 1.2,
    swayAmp: 0.04,
    swayRate: 2.3,
  },
  {
    x: ANNEX_X + 0.526,
    z: -0.468,
    scale: 0.53,
    yaw: 2.7,
    tone: 0,
    variant: 1,
    bendX: -0.02,
    bendZ: 0.03,
    swayPhase: 3.4,
    swayAmp: 0.05,
    swayRate: 2.6,
  },
  {
    x: PIT.x,
    z: PIT.z,
    scale: 0.356,
    yaw: 1.6,
    tone: 1,
    variant: 0,
    bendX: 0.01,
    bendZ: -0.01,
    swayPhase: 0.2,
    swayAmp: 0.06,
    swayRate: 3.2,
  },
]

/** 院里的散石：案子脚边一块、水桶边一块、坑外一块 */
export const PEBBLES: readonly ScatterSpot[] = [
  { x: ANNEX_X - 0.62, z: -0.28, size: 0.034 },
  { x: ANNEX_X + 0.24, z: -0.04, size: 0.026 },
  { x: ANNEX_X + 0.16, z: 0.62, size: 0.03 },
]
