/**
 * 木材厂的布局：一顶精致帐篷（`living` 档）居中偏后当主帐，锯木台在正前偏左、
 * 原木堆在左中、木牌在左后、板堆在右前；树比别家多几棵 —— 圆冠与松混着站，
 * 从左后一直拢到右后，木栏只拦两侧，树桩与零星木头填空位。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：帐篷半径 0.37、高 0.88；
 * 锯木台是全场第二高的件（0.38），其余家当都贴地。
 * 三件主件（帐 / 锯木台 / 木牌）沿视线轴摆开，四个方位看过去都不叠。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import type { LogStackSpot, PlankStackSpot } from '@src/game/models/parts/lumberWood'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：居中偏后，门朝左前、正对锯木台；`living` 档 —— 三道腰带、两道花边、门旁一枚赤陶圆牌 */
export const TENT: TentShape = {
  x: 0.08,
  z: -0.24,
  radius: 0.37,
  height: 0.88,
  sides: 12,
  poles: 6,
  yaw: 0.45,
}

/**
 * 木材厂这顶帐篷的配色：奶白帆布不变，裙边与三道腰带换成压得更深的林绿 ——
 * 比伐木场那顶的苔绿沉一档，两座木作坊挨着摆也分得出哪座是加工的那座。
 */
export const SAWMILL_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#7fae94'),
  canvasDeep: new Color('#5a8870'),
  trim: new Color('#ffe08a'),
  band: new Color('#2f6e5a'),
  rope: PALETTE.rope,
})

/** 锯木台：中心与朝向（yaw 后局部 x 是台面的长向、锯片顺着它立） */
export interface SawTableSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/** 锯木台：正前偏左，长边斜着横过正面镜头 */
export const SAW_TABLE: SawTableSpot = { x: -0.3, z: 0.42, yaw: -0.7 }

/** 原木堆：左中，原木沿局部 z 躺着、梢头朝外；木头堆不是主角，只码两排 */
export const LOG_STACK: LogStackSpot = {
  x: -0.62,
  z: 0.08,
  yaw: 0.9,
  rows: [3, 2],
  length: 0.28,
  radius: 0.036,
}

/** 木牌：左后一根粗桩顶着一截横原木（年轮朝着镜头），木下挂一面小布招 */
export interface LogSignSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

export const LOG_SIGN: LogSignSpot = { x: -0.7, z: -0.28, yaw: -0.9 }

/** 板堆：右前，锯好的板长沿局部 x 码着 */
export const PLANK_STACK: PlankStackSpot = {
  x: 0.55,
  z: 0.34,
  yaw: -0.4,
  layers: 6,
  length: 0.3,
  width: 0.12,
}

/** 树桩：中心、粗细与高矮 */
export interface StumpSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
}

/** 树桩：台前一只、右侧一只 */
export const STUMPS: readonly StumpSpot[] = [
  { x: 0.16, z: 0.6, radius: 0.055, height: 0.08 },
  { x: 0.64, z: 0.02, radius: 0.05, height: 0.07 },
]

/** 躺在地上的一根原木：正前，等着上台 */
export const LOOSE_LOG = { x: -0.05, z: 0.7, yaw: -0.5, length: 0.22, radius: 0.032 } as const

/** 木栏：左右各一段，正面与背面开口 —— 木头从正面进出 */
export const FENCE = {
  radius: 0.82,
  height: 0.18,
  sections: [
    { from: 142, to: 252, posts: 5 },
    { from: 266, to: 340, posts: 4 },
  ],
} satisfies FenceShape

/**
 * 场边的树：比别家多 —— 两棵松在右后与左后、三棵圆冠树沿左后到右侧站着，
 * 圆冠是 `treeModel.ts` 的 variant 2，松是 variant 0/1，全部比帐篷矮一截，
 * 只填主件之外的空位。换季跟着变色、起风会摆。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.12,
    z: -0.72,
    scale: 0.62,
    yaw: 0.6,
    tone: 0,
    variant: 0,
    bendX: 0.02,
    bendZ: -0.015,
    swayPhase: 0.5,
    swayAmp: 0.04,
    swayRate: 2.3,
  },
  {
    x: 0.45,
    z: -0.62,
    scale: 0.55,
    yaw: 2.2,
    tone: 1,
    variant: 1,
    bendX: -0.018,
    bendZ: 0.012,
    swayPhase: 1.9,
    swayAmp: 0.035,
    swayRate: 2.6,
  },
  {
    x: -0.52,
    z: -0.6,
    scale: 0.5,
    yaw: 3.9,
    tone: 0,
    variant: 2,
    bendX: 0.03,
    bendZ: 0.02,
    swayPhase: 4.1,
    swayAmp: 0.05,
    swayRate: 2.2,
  },
  {
    x: -0.78,
    z: 0.32,
    scale: 0.42,
    yaw: 1.2,
    tone: 1,
    variant: 2,
    bendX: -0.02,
    bendZ: -0.01,
    swayPhase: 2.6,
    swayAmp: 0.045,
    swayRate: 2.4,
  },
  {
    x: 0.8,
    z: -0.06,
    scale: 0.38,
    yaw: 5.1,
    tone: 0,
    variant: 2,
    bendX: 0.015,
    bendZ: 0.02,
    swayPhase: 5.3,
    swayAmp: 0.05,
    swayRate: 2.1,
  },
]
