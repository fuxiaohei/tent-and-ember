/**
 * 伐木场升级（植树）的布局：主格原样就是伐木场 —— 帐篷 / 木栏 / 锯棚 / 原木垛全按
 * `lumberCampStyle.ts` 的数摆，一格不变；隔壁那格是补种的院子：一张两行的育苗床、一张拌土的案子、
 * 一捆等着下地的光杆苗、一只水桶、一个支着三根桩的定植坑。
 *
 * 院子的栏从两格公共边的上角起，绕过附属格的西北、东北、东沿、东南，围成朝主格敞口的院子 ——
 * 主格那道栏的收头与它隔开一小段，那就是院门。折线画法与大营同一份（`kit/fence.ts`）。
 * 敞口边上就是育苗床 —— 从伐木场这头看过去，先看见苗。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：最高的案子 0.24，不到主帐（0.8）的三分之一；
 * 院里的树排成一条长势 —— 床里的苗、定植的幼树、长成的小松，一眼看得出这块地在长树。
 *
 * 数值只写一份；构件画法在 `timberCampModel.ts`，共用图元在 `kit/`。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { TILE_STEP_X } from '@src/game/models/kit/geometry'
import type { FenceLineShape } from '@src/game/models/kit/fence'
import type { GroundPatch } from '@src/game/models/buildings/lumberCampStyle'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/**
 * 主格那顶帐篷的配色：跟伐木场同一个做法（奶白帆布 + 绿裙边 + 绿腰带），
 * 但绿压得更深一档 —— 两座挨着摆也认得出这一格是「已经在种树」的那座。
 */
export const TIMBER_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#6f9f56'),
  canvasDeep: new Color('#4f7d3d'),
  trim: new Color('#ffdc7a'),
  band: new Color('#3e6c30'),
  rope: PALETTE.rope,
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
export interface SeedBedSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly length: number
  readonly width: number
}

export const BED = {
  x: ANNEX_X - 0.24,
  z: 0.3,
  yaw: -0.35,
  length: 0.54,
  width: 0.26,
} as const satisfies SeedBedSpot

/** 拌土的案子：四条腿、一块台面，台面上一盘湿土插着三株苗，另一头一只装土的木箱 */
export interface BenchSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly width: number
  readonly depth: number
  readonly height: number
}

export const BENCH = {
  x: ANNEX_X - 0.4,
  z: -0.4,
  yaw: 0.45,
  width: 0.4,
  depth: 0.24,
  height: 0.24,
} as const satisfies BenchSpot

/** 一捆光杆苗：根部扎着，梢头朝后栏靠过去 */
export interface SaplingBundleSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly count: number
  readonly height: number
  /** 梢头比根偏出去多远：偏得越多，捆越斜 */
  readonly lean: number
}

export const BUNDLE = {
  x: ANNEX_X + 0.42,
  z: -0.4,
  yaw: -0.35,
  count: 6,
  height: 0.44,
  lean: 0.2,
} as const satisfies SaplingBundleSpot

/** 水桶：定植完要浇的那一桶，摆在案子与定植坑之间 */
export const BARREL = { x: ANNEX_X + 0.1, z: -0.18, radius: 0.085, height: 0.24 } as const

/** 定植坑：坑里一棵刚栽下的幼树，坑外三根桩撑着，挖出来的土堆在坑边 */
export interface PlantingPitSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly stakeHeight: number
}

export const PIT = {
  x: ANNEX_X + 0.38,
  z: 0.44,
  radius: 0.15,
  stakeHeight: 0.26,
} as const satisfies PlantingPitSpot

/** 插在坑边的铲子：铲头立着，柄斜着翘起来 */
export interface SpadeSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

export const SPADE = { x: ANNEX_X + 0.6, z: 0.16, yaw: 0.9 } as const satisfies SpadeSpot

/** 一块踩实的地：`seed` 只决定这一圈边缘的抖法 */
/**
 * 院里的地：床、案子、苗捆、水桶各压一块土；门口那两块是从主格走进来的一路。
 * 土只压在家当脚下，空地留着草 —— 院子是踩出来的，不是铺出来的。
 */
export const YARD_GROUND: readonly GroundPatch[] = [
  { x: BED.x, z: BED.z, radius: 0.28, bias: 1, seed: 12 },
  { x: BENCH.x, z: BENCH.z, radius: 0.26, bias: 1, seed: 3 },
  { x: BUNDLE.x, z: BUNDLE.z, radius: 0.14, bias: 0.96, seed: 5 },
  { x: BARREL.x, z: BARREL.z, radius: 0.11, bias: 0.96, seed: 7 },
  { x: ANNEX_X - 0.8, z: -0.38, radius: 0.09, bias: 1, seed: 21 },
  { x: ANNEX_X - 0.7, z: -0.37, radius: 0.08, bias: 0.99, seed: 23 },
]

/** 地上散着的一小块：土块、石头都用它 */
export interface ScatterSpot {
  readonly x: number
  readonly z: number
  readonly size: number
}

/** 床边翻出来的土块：土没拍碎，堆在床沿 */
export const CLODS: readonly ScatterSpot[] = [
  { x: BED.x - 0.3, z: BED.z + 0.19, size: 0.036 },
  { x: BED.x - 0.24, z: BED.z + 0.23, size: 0.026 },
  { x: BED.x + 0.26, z: BED.z - 0.17, size: 0.03 },
]

/**
 * 院里的树：左边一棵长成的松、后头一棵更小的、定植坑里那棵刚栽下的。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const YARD_TREES: readonly TreeItem[] = [
  {
    x: ANNEX_X - 0.58,
    z: 0.02,
    scale: 0.5,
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
    x: ANNEX_X - 0.04,
    z: -0.66,
    scale: 0.36,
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
    scale: 0.2,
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
