/**
 * 石料场（采石场升级）的附属格布局：一面挖下去的石坑占住东半格 —— 坑沿一圈半埋的
 * 围石，坑里两圈切面台阶越挖越深；一块跳板从坑里搭到坑沿；劈石台在北，锤与楔还搁在
 * 石案上；凿好的方石码在西边院门旁等着运走；石渣撒了一路。木栏贴附属格的
 * 西北 → 东北 → 东沿 → 东南，围成朝主格敞口的院子（与植树的院子同一道栏）。
 *
 * 主格原样是采石场（构件从 `quarryModel` 借），只有帐篷配色的灰压深一档。
 * 尺寸按一格地（`HEX_SIZE = 1`）量：坑外沿半径 0.4，最高的劈石案 0.26，
 * 不到主帐（0.9）的三分之一。
 *
 * 数值只写一份；构件画法在 `stoneYardModel.ts`，共用图元在 `kit/`。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { TILE_STEP_X } from '@src/game/models/kit/geometry'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'
import type { BlockSpot, RubbleSpot } from '@src/game/models/buildings/quarryStyle'

/** 隔壁那格的格心：主格是格心原点（与植树的院子同一格位） */
export const ANNEX_X = TILE_STEP_X

/**
 * 主格那顶帐篷的配色：跟采石场同一个做法（奶白帆布 + 石头灰裙边腰带），
 * 但灰压得更深一档 —— 两座挨着摆也认得出这一格是「已经开坑」的那座。
 */
export const STONE_YARD_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#b59c7c'),
  canvasDeep: new Color('#8a7358'),
  trim: new Color('#ffdc8a'),
  band: new Color('#9a5a34'),
  rope: PALETTE.rope,
})

/** 石坑：中心与坑沿半径 —— 坑里的圈层按它往里收 */
export const PIT = { x: ANNEX_X + 0.34, z: 0.16, radius: 0.4 } as const

/**
 * 坑沿的围石：一圈半埋的碎石，把坑口的边压住。
 * 西侧留了口（195° 附近）给跳板进出。
 */
export const PIT_RIM: readonly RubbleSpot[] = [
  { x: ANNEX_X + 0.746, z: 0.269, radius: 0.055, height: 0.038, tone: 0 },
  { x: ANNEX_X + 0.55, z: 0.524, radius: 0.062, height: 0.042, tone: 1 },
  { x: ANNEX_X + 0.231, z: 0.566, radius: 0.05, height: 0.036, tone: 2 },
  { x: ANNEX_X - 0.024, z: 0.37, radius: 0.058, height: 0.04, tone: 0 },
  { x: ANNEX_X + 0.043, z: -0.137, radius: 0.052, height: 0.037, tone: 1 },
  { x: ANNEX_X + 0.34, z: -0.26, radius: 0.06, height: 0.042, tone: 2 },
  { x: ANNEX_X + 0.637, z: -0.137, radius: 0.048, height: 0.034, tone: 1 },
  { x: ANNEX_X + 0.704, z: 0.37, radius: 0.045, height: 0.032, tone: 2 },
  { x: ANNEX_X + 0.237, z: -0.226, radius: 0.05, height: 0.035, tone: 0 },
]

/** 坑壁的切面台阶：半埋的方石贴着圈沿，不上亮顶 —— 读成嵌在坑壁的基岩唇 */
export const LEDGES: readonly BlockSpot[] = [
  { x: ANNEX_X + 0.16, z: 0.32, w: 0.16, h: 0.03, d: 0.09, yaw: -0.5, y: 0.002, cap: false },
  { x: ANNEX_X + 0.44, z: 0.28, w: 0.13, h: 0.03, d: 0.08, yaw: 0.35, y: 0.002, cap: false },
]

/** 跳板：从坑里搭到坑沿的一块木板，往院门那头翘，外脚垫一块撑木 */
export const RAMP = { x: ANNEX_X + 0.08, z: 0.12, yaw: -0.25, length: 0.44, width: 0.1, pitch: 0.26 } as const

/**
 * 石料垛：凿好的方石码在院门旁等着运走 —— 三块打底、两块收窄、一块压顶，
 * 旁边还躺着一块刚凿出来的（`y: 0` 那两块是地上单放的）。
 */
export const STACK: readonly BlockSpot[] = [
  { x: ANNEX_X - 0.52, z: 0.5, w: 0.115, h: 0.07, d: 0.09, yaw: 0.35, y: 0 },
  { x: ANNEX_X - 0.4, z: 0.455, w: 0.115, h: 0.07, d: 0.09, yaw: 0.35, y: 0 },
  { x: ANNEX_X - 0.28, z: 0.41, w: 0.115, h: 0.07, d: 0.09, yaw: 0.35, y: 0 },
  { x: ANNEX_X - 0.46, z: 0.478, w: 0.115, h: 0.07, d: 0.09, yaw: 0.35, y: 0.076 },
  { x: ANNEX_X - 0.34, z: 0.433, w: 0.115, h: 0.07, d: 0.09, yaw: 0.35, y: 0.076 },
  { x: ANNEX_X - 0.4, z: 0.455, w: 0.115, h: 0.07, d: 0.09, yaw: 0.35, y: 0.152 },
  { x: ANNEX_X - 0.68, z: 0.34, w: 0.1, h: 0.055, d: 0.085, yaw: -0.8, y: 0 },
]

/** 劈石台：一块大平石当案子，位置与朝向 */
export const SPLIT = { x: ANNEX_X - 0.12, z: -0.42, yaw: 0.5, w: 0.22, h: 0.12, d: 0.15 } as const

/** 嵌在案上石缝里的楔子：位置与朝向 */
export const SPLIT_WEDGES: readonly { readonly x: number; readonly z: number; readonly yaw: number }[] = [
  { x: ANNEX_X - 0.18, z: -0.46, yaw: 0.2 },
  { x: ANNEX_X - 0.08, z: -0.38, yaw: 0.9 },
]

/** 石渣：坑沿、跳板脚、劈石台边撒着的边角料 */
export const DEBRIS: readonly RubbleSpot[] = [
  { x: ANNEX_X + 0.1, z: 0.72, radius: 0.05, height: 0.038, tone: 0 },
  { x: ANNEX_X + 0.52, z: 0.68, radius: 0.042, height: 0.032, tone: 1 },
  { x: ANNEX_X + 0.78, z: 0.5, radius: 0.038, height: 0.028, tone: 2 },
  { x: ANNEX_X - 0.18, z: 0.24, radius: 0.045, height: 0.034, tone: 1 },
  { x: ANNEX_X - 0.3, z: 0.08, radius: 0.036, height: 0.026, tone: 0 },
  { x: ANNEX_X + 0.14, z: -0.66, radius: 0.048, height: 0.036, tone: 2 },
  { x: ANNEX_X - 0.44, z: -0.62, radius: 0.04, height: 0.03, tone: 1 },
  { x: ANNEX_X + 0.66, z: -0.52, radius: 0.036, height: 0.026, tone: 0 },
  { x: ANNEX_X - 0.02, z: -0.72, radius: 0.042, height: 0.032, tone: 2 },
  { x: ANNEX_X + 0.32, z: 0.78, radius: 0.038, height: 0.028, tone: 1 },
  { x: ANNEX_X - 0.62, z: 0.14, radius: 0.04, height: 0.03, tone: 0 },
  { x: ANNEX_X + 0.86, z: 0.12, radius: 0.034, height: 0.026, tone: 2 },
  { x: ANNEX_X + 0.62, z: 0.62, radius: 0.036, height: 0.028, tone: 1 },
]

/**
 * 院里的地：石坑外圈、劈石台、石料垛各压一块踩实的土，
 * 门口那两块是从主格走进来的一路（与植树的院子同一套摆法）。
 */
export const YARD_GROUND: readonly { readonly x: number; readonly z: number; readonly radius: number; readonly bias: number; readonly seed: number }[] = [
  { x: PIT.x, z: PIT.z, radius: 0.48, bias: 1, seed: 12 },
  { x: SPLIT.x, z: SPLIT.z, radius: 0.24, bias: 1, seed: 3 },
  { x: ANNEX_X - 0.42, z: 0.45, radius: 0.22, bias: 0.98, seed: 5 },
  { x: ANNEX_X - 0.8, z: -0.38, radius: 0.09, bias: 1, seed: 21 },
  { x: ANNEX_X - 0.7, z: -0.37, radius: 0.08, bias: 0.99, seed: 23 },
]

/**
 * 院里的树：右后一棵长成的松、左后一棵更小的 —— 坑边不种树（根会拱裂坑沿）。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const PIT_TREES: readonly TreeItem[] = [
  {
    x: ANNEX_X + 0.72,
    z: -0.5,
    scale: 0.44,
    yaw: 1.3,
    tone: 1,
    variant: 0,
    bendX: 0.018,
    bendZ: -0.012,
    swayPhase: 2.1,
    swayAmp: 0.038,
    swayRate: 2.4,
  },
  {
    x: ANNEX_X - 0.56,
    z: -0.66,
    scale: 0.3,
    yaw: 3.2,
    tone: 0,
    variant: 1,
    bendX: -0.022,
    bendZ: 0.018,
    swayPhase: 4.6,
    swayAmp: 0.05,
    swayRate: 2.7,
  },
]
