/**
 * 仓库的布局：后方一顶大号干活帐篷，是最宽门洞的那一档 —— 货从这里进出；
 * 门朝 45° 镜头（第一格），货箱码在门右、木桶与麻袋码在门左，吊臂立在货堆右后；
 * 木栏只拦左右两侧，三棵松贴栏站着。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：帐篷半径 0.4、高 0.92，比营地那顶大一圈；
 * 家当按四宫格视线沿轴摆：门前的 45° 楔形留空，箱在 (+x, −z)、桶与袋在 (−x, +z)，四角看过去都不叠。
 */
import { Color } from 'three/webgpu'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/**
 * 仓库这顶帐篷的配色：点缀色给得比别家多 —— 裙边压成可可、缝边与纹饰再深一档，
 * 两道腰带换成深赭。仓库归仓储那一类，不跟营地的橙红抢色，帆布锥面还是奶白。
 */
export const WAREHOUSE_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#a06b3c'),
  canvasDeep: new Color('#7d5738'),
  trim: new Color('#f5e8cf'),
  band: new Color('#8a5a35'),
  rope: PALETTE.rope,
})

/** 帐篷：居中偏后，门朝 +z；`work2` 档 —— 两道细腰带、方窗、门上一根门轴杆 */
export const TENT: TentShape = {
  x: 0,
  z: -0.18,
  radius: 0.4,
  height: 0.92,
  sides: 12,
  poles: 6,
  yaw: -0.45,
}

/** 木栏：左右各一段，正面与背面开口 —— 门口那条卸货的路要留出来 */
export const FENCE = {
  radius: 0.84,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 4 },
    { from: -35, to: 35, posts: 4 },
  ],
} satisfies FenceShape

/** 一只货箱：中心、边长、绕 y 转多少、离地多高（叠上去的那只给 `y`） */
export interface CrateSpot {
  readonly x: number
  readonly z: number
  readonly size: number
  readonly yaw: number
  readonly y: number
}

export const CRATE = { base: BASE_Y + 0.003, heightRatio: 0.82, strapOffset: 0.34 } as const

export function crateTop(spot: CrateSpot): number {
  return CRATE.base + spot.y + spot.size * CRATE.heightRatio
}

/** 货箱：两只并排、一只压在中间 —— 卸下来的货还没来得及入库 */
export const CRATES: readonly CrateSpot[] = [
  { x: 0.52, z: 0.02, size: 0.22, yaw: 0.08, y: 0 },
  { x: 0.66, z: -0.16, size: 0.2, yaw: -0.16, y: 0 },
  { x: 0.59, z: -0.07, size: 0.18, yaw: 0.38, y: 0.18 },
  { x: 0.59, z: -0.07, size: 0.16, yaw: -0.42, y: 0.33 },
]

/** 主货堆底下垫的木托：尺寸刚好托住底下那两只箱子 */
export const PALLET = { x: 0.59, z: -0.07, width: 0.44, depth: 0.34 } as const

/** 一只木桶：中心、半径、高；`lying` 是躺倒的（高就是长度） */
export interface BarrelSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
  readonly lying?: boolean
}

/** 木桶：左前两只，小的靠外 */
export const BARRELS: readonly BarrelSpot[] = [
  { x: -0.58, z: 0.16, radius: 0.075, height: 0.2 },
  { x: -0.46, z: 0.34, radius: 0.066, height: 0.18 },
  { x: 0.62, z: 0.24, radius: 0.07, height: 0.18, lying: true },
]

/** 一只麻袋：中心、鼓起来的半径、高 */
export interface SackSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
}

/** 麻袋：靠右侧两只，一小一大 */
export const SACKS: readonly SackSpot[] = [
  { x: -0.24, z: 0.6, radius: 0.085, height: 0.16 },
  { x: -0.08, z: 0.66, radius: 0.075, height: 0.14 },
  { x: -0.38, z: 0.5, radius: 0.07, height: 0.13 },
  { x: -0.44, z: -0.3, radius: 0.065, height: 0.12 },
  { x: 0.6, z: 0.46, radius: 0.075, height: 0.14 },
]

/**
 * 吊臂：立在货堆右后、臂探到货堆上空 —— 一格里最高的天际线标志，越过帐篷脊。
 * 柱脚贴着栅栏线站（跟树同一圈）；臂尖下的吊箱悬在货堆上空，比码好的箱子高一线。
 */
export const HOIST = {
  x: 0.7,
  z: -0.36,
  height: 1.04,
  /** 臂尖：探进货堆上空，比柱顶再高一点 */
  tip: { x: 0.54, z: -0.12, y: 1.12 },
  /** 吊箱的底面高度与摆位沿用地上货箱的口径。 */
  load: { y: 0.61, size: 0.12, yaw: 0.32 },
} as const

/**
 * 场边的三棵松：左后、右后、左前，只贴栏边站 —— 全部比帐篷矮一截。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.56,
    z: -0.54,
    scale: 0.5,
    yaw: 0.7,
    tone: 0,
    variant: 1,
    bendX: 0.02,
    bendZ: -0.015,
    swayPhase: 0.5,
    swayAmp: 0.04,
    swayRate: 2.3,
  },
  {
    x: 0.54,
    z: -0.56,
    scale: 0.44,
    yaw: 2.2,
    tone: 1,
    variant: 0,
    bendX: -0.018,
    bendZ: 0.012,
    swayPhase: 1.9,
    swayAmp: 0.035,
    swayRate: 2.6,
  },
  {
    x: -0.68,
    z: 0.2,
    scale: 0.34,
    yaw: 3.9,
    tone: 1,
    variant: 1,
    bendX: 0.03,
    bendZ: 0.02,
    swayPhase: 4.1,
    swayAmp: 0.05,
    swayRate: 2.2,
  },
]
