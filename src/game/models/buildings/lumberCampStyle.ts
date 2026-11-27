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
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'

/** 第一格的视线轴：局部 +z 朝着镜头（右前方），局部 +x 朝屏幕右 */
const FACING = -Math.PI / 4

/** 帐篷：后方中位（三角的上角），门朝棚子与木垛之间；`living` 档，全场最大的锚点 */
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
