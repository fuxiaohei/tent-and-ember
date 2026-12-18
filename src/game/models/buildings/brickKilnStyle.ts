/**
 * 砖窑的布局：一座鼓肚的圆窑占住中后、贴着后栏的松树，窑口朝 +z（315° 视角的右下）——
 * 这座的主角是窑，干活帐篷缩到最小一档（半径 0.24、高 0.56），贴在左后只当个料具棚，
 * 门也朝 +z。左前是晾砖场（砖坯一行行摊在地上走水），窑后侧码着烧好的砖垛，
 * 柴堆在右前，泥料堆与水桶在中间 —— 泥、水、柴、窑、砖，就是烧砖这一套动作的顺序。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：窑身半径 0.34、连穹顶高约 0.6，全场最高；
 * 家当按四宫格视线沿轴摆，窑口前留出膛口的位置，四个方位看过去都不叠。
 *
 * 数值只写一份；构件画法在 `brickKilnModel.ts`，共用图元在 `kit/`。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：缩到最小一档，只当料具棚 —— 高度只到窑肩，门朝 +z（315° 视角的右下） */
export const TENT: TentShape = {
  x: -0.44,
  z: -0.3,
  radius: 0.24,
  height: 0.56,
  sides: 12,
  poles: 6,
  yaw: 0,
}

/**
 * 砖窑这顶帐篷的配色：奶白帆布 + 砖红的裙边与腰带 ——
 * 这座的点缀色从它烧出来的砖里取，跟采土场的暖赭同源。
 */
export const BRICK_KILN_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#d07a54'),
  canvasDeep: new Color('#a65337'),
  trim: new Color('#ffdc8a'),
  band: new Color('#a83e22'),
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

/**
 * 砖窑：窑身是矮圆筒，顶上鼓一肚穹顶，窑口朝 +z（315° 视角的右下）。
 * 连穹顶高约 0.6 —— 全场最高的天际线标志，越过小帐篷的脊；窑身贴着后栏的松树。
 */
export const KILN = {
  x: 0.32,
  z: -0.16,
  radius: 0.34,
  /** 圆筒段高（穹顶坐在它上面） */
  drum: 0.4,
  /** 穹顶鼓多高 */
  dome: 0.32,
  /** 窑口的朝向：+z */
  yaw: 1.5708,
} as const

/** 窑体与窑口的配色：烧结的暖砖色，箍带压深、膛口近黑 */
export const KILN_BODY = new Color('#ca7550')
export const KILN_BAND = new Color('#a15239')
export const KILN_MOUTH = new Color('#48332a')

/** 成品砖：烧出来的砖红（砖坯的泥色直接取矿点的黏土色档） */
export const FIRED_BRICK = new Color('#d05e3d')

/** 一块砖：中心、朝向（晾场按行摆、砖垛按层码） */
export interface BrickSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/** 晾砖场：砖坯一行行摊在地上走水，行距留开、行内等分 */
export const RAW_ROWS: readonly { readonly x: number; readonly z: number; readonly yaw: number; readonly count: number }[] = [
  { x: -0.5, z: 0.52, yaw: -0.5, count: 5 },
  { x: -0.34, z: 0.64, yaw: -0.5, count: 5 },
  { x: -0.58, z: 0.4, yaw: -0.5, count: 4 },
]

/** 砖垛：烧好的砖码在窑后侧，层与层错开半块（跑砖式），缝才透气 */
export const STACKS: readonly { readonly x: number; readonly z: number; readonly yaw: number; readonly courses: number }[] = [
  { x: 0.66, z: -0.42, yaw: 0.4, courses: 4 },
  { x: 0.7, z: -0.08, yaw: 0.9, courses: 2 },
]

/** 柴堆：烧窑的火柴，窑口侧前方码了三根短圆木 */
export const LOGS = { x: 0.38, z: 0.62, yaw: -0.4 } as const

/** 泥料堆：和好的泥，铲子插在堆边 */
export const MUD = { x: -0.14, z: 0.28, radius: 0.14 } as const

/** 水桶：和泥用水，摆在泥堆与晾砖场之间 */
export const BARREL = { x: 0.06, z: 0.52, radius: 0.085, height: 0.22 } as const

/**
 * 场边的三棵松：贴栏边站 —— 全部比窑顶矮一截，
 * 砖窑自家的摆位，不与其它建筑重复。窑边不种树（根会拱裂窑基）。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.76,
    z: -0.56,
    scale: 0.42,
    yaw: 1.7,
    tone: 0,
    variant: 1,
    bendX: -0.02,
    bendZ: 0.014,
    swayPhase: 0.9,
    swayAmp: 0.042,
    swayRate: 2.2,
  },
  {
    x: 0.28,
    z: -0.7,
    scale: 0.46,
    yaw: 0.3,
    tone: 1,
    variant: 0,
    bendX: 0.02,
    bendZ: -0.016,
    swayPhase: 3.1,
    swayAmp: 0.034,
    swayRate: 2.5,
  },
  {
    x: -0.78,
    z: 0.24,
    scale: 0.3,
    yaw: 4.4,
    tone: 1,
    variant: 1,
    bendX: 0.026,
    bendZ: 0.02,
    swayPhase: 5.2,
    swayAmp: 0.05,
    swayRate: 2.8,
  },
]
