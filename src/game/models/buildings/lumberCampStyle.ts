/**
 * 伐木场的布局：帐篷在后方正中，松树与圆冠树在右后与两侧，锯棚在左前、
 * 原木垛在右前，树桩与石头贴着边，木栏绕过左后与右侧，场心留白。
 *
 * 方位按四宫格第一格（45°）的镜头定：屏幕右是 (+x, −z)，朝镜头是 (+x, +z)。
 * 每件都按一格地（`HEX_SIZE = 1`）量；三个主件（帐 / 锯木场 / 垛）摆成对称三角、都贴外圈，
 * 互相至少空出 0.19；尺寸层级是帐 > 松 > 锯木架 > 木料，树与小件只填三角外的空位。
 *
 * 帐篷复用 `tentModel.ts`、木栏复用 `kit/fence.ts` 的围栏；
 * 树是 `TreeItem`（`treeModel.ts` 画，会风摆、会跟着换季变色），其余几何在
 * `lumberCampModel.ts` / `lumberWood.ts` / `sawmillModel.ts` 里照参考图拼。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 第一格的视线轴：局部 +z 朝着镜头（右前方），局部 +x 朝屏幕右 */
const FACING = -Math.PI / 4

/** 帐篷：后方中位（三角的上角），门朝棚子与木垛之间；`work1` 档，全场最大的锚点 */
export const TENT: TentShape = {
  x: -0.23,
  z: -0.23,
  radius: 0.33,
  height: 0.8,
  sides: 12,
  poles: 6,
  yaw: -Math.PI / 4,
}

/**
 * 伐木场这顶帐篷的配色：帆布主体仍是全场那套奶白，只有裙边与腰带换成苔绿 ——
 * 绿色是这座的记号，不是它的底色，远看还是一顶木作坊的帐篷。
 */
export const LUMBER_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#8db85e'),
  canvasDeep: new Color('#618c42'),
  trim: new Color('#ffe08a'),
  band: new Color('#4a7a32'),
  rope: PALETTE.rope,
})

/**
 * 木栏：两段，左后一段与右后一段贴着格边；正面与左前开着口 ——
 * 锯棚立在口上、木头从那儿进场。
 */
export const FENCE = {
  radius: 0.82,
  height: 0.18,
  sections: [
    { from: 142, to: 252, posts: 6 },
    { from: 266, to: 340, posts: 5 },
  ],
} satisfies FenceShape

/** 锯木场的干活区：左前贴边（三角的左下角），原木长边斜着横过画面、年轮端面朝着镜头 */
export const SAWMILL = { x: -0.2, z: 0.5, yaw: -1.35 } as const

/** 原木垛：右前贴边（三角的右下角），原木锯短、年轮端面朝着镜头 */
export const LOG_STACK = { x: 0.46, z: -0.2, yaw: FACING, rows: [5, 4, 3, 2], length: 0.34, radius: 0.04 } as const

/** 两个树桩：棚子与帐篷之间的左前、垛与灌木之间的右前 */
export const STUMPS: readonly { readonly x: number; readonly z: number; readonly radius: number; readonly height: number }[] = [
  { x: -0.45, z: 0.5, radius: 0.06, height: 0.085 },
  { x: 0.5, z: 0.42, radius: 0.052, height: 0.075 },
  { x: 0.52, z: 0.54, radius: 0.045, height: 0.062 },
]

/** 石头：帐篷右脚边一小堆 */
export const ROCKS: readonly { readonly x: number; readonly z: number; readonly radius: number }[] = [
  { x: 0.12, z: -0.4, radius: 0.042 },
  { x: 0.2, z: -0.3, radius: 0.03 },
  { x: 0.04, z: -0.48, radius: 0.035 },
  { x: 0.34, z: -0.52, radius: 0.038 },
  { x: 0.62, z: 0.06, radius: 0.03 },
  { x: 0.28, z: -0.56, radius: 0.028 },
]

/**
 * 场边的树：三棵松树 —— 右后一棵、左侧一棵、前中一棵小的，只填三角外的空位。
 * 全部比帐篷矮一截（最高的松 0.65 < 帐 0.8）；variant 0/1 是松树（`treeModel.ts`，
 * variant 2 的圆冠留着备用），换季跟着变色、起风会摆。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: 0.25,
    z: -0.62,
    scale: 0.52,
    yaw: 0.6,
    tone: 0,
    variant: 0,
    bendX: 0.02,
    bendZ: -0.015,
    swayPhase: 0.4,
    swayAmp: 0.03,
    swayRate: 2.2,
  },
  {
    x: -0.7,
    z: 0.1,
    scale: 0.4,
    yaw: 1.1,
    tone: 1,
    variant: 1,
    bendX: 0.015,
    bendZ: 0.01,
    swayPhase: 2.6,
    swayAmp: 0.03,
    swayRate: 2.1,
  },
  {
    x: 0.22,
    z: 0.62,
    scale: 0.2,
    yaw: 3.2,
    tone: 1,
    variant: 0,
    bendX: -0.012,
    bendZ: 0.008,
    swayPhase: 0.9,
    swayAmp: 0.038,
    swayRate: 3.0,
  },
]

/** 一块踩实的地：`seed` 只决定这一圈边缘的抖法，两块地挨着摆也不会长成同一个圆 */
export interface GroundPatch {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly bias: number
  readonly seed: number
}

/** 院子里的地面：土压在锯木区、木垛、树桩与帐篷门口这几块 —— 只有影子时家当是悬着的 */
export const GROUND: readonly GroundPatch[] = [
  { x: -0.2, z: 0.5, radius: 0.24, bias: 1, seed: 2 },
  { x: 0.46, z: -0.2, radius: 0.2, bias: 0.99, seed: 5 },
  { x: 0.5, z: 0.44, radius: 0.12, bias: 1, seed: 7 },
  { x: -0.02, z: 0.08, radius: 0.12, bias: 0.97, seed: 3 },
  // 门口到锯木区踩出来的一路：几块小土连成一条，比一整块大圆自然
  { x: -0.14, z: 0.24, radius: 0.09, bias: 1, seed: 9 },
  { x: -0.17, z: 0.35, radius: 0.085, bias: 0.99, seed: 11 },
]

/** 一片木屑：只做剪影，不做形状 */
export interface ChipSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly length: number
  readonly width: number
}

/** 地上的木屑：锯口、桩边散着的几片薄木片 */
export const CHIPS: readonly ChipSpot[] = [
  { x: -0.42, z: 0.62, yaw: 0.4, length: 0.075, width: 0.028 },
  { x: -0.31, z: 0.73, yaw: 1.9, length: 0.06, width: 0.024 },
  { x: -0.1, z: 0.62, yaw: 2.6, length: 0.055, width: 0.022 },
  { x: 0.06, z: 0.52, yaw: 0.9, length: 0.07, width: 0.026 },
  { x: 0.28, z: 0.44, yaw: 2.2, length: 0.05, width: 0.02 },
  { x: 0.56, z: 0.3, yaw: 1.3, length: 0.062, width: 0.024 },
  { x: -0.46, z: 0.34, yaw: 2.9, length: 0.052, width: 0.021 },
  { x: 0.5, z: -0.02, yaw: 0.6, length: 0.058, width: 0.023 },
]

/**
 * 栏柱上系的一条赤陶布：取右后那根收头柱（340°），正对着木垛。
 * 一座建筑只留这一处赤陶 —— 全场最亮的一点色，眼睛有地方落。
 */
const RAG_ANGLE = (340 * Math.PI) / 180
/** 布挂在柱外侧：离柱心多远才不插进柱子里 */
const RAG_CLEARANCE = 0.022

export const RAG = {
  x: Math.cos(RAG_ANGLE) * (FENCE.radius + RAG_CLEARANCE),
  z: Math.sin(RAG_ANGLE) * (FENCE.radius + RAG_CLEARANCE),
  yaw: RAG_ANGLE + Math.PI / 2,
} as const
