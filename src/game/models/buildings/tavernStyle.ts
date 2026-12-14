/**
 * 酒馆的布局：一顶精致帐篷（`living` 档）居中偏后当主帐，桌凳在左前、
 * 酒桶与酒坛在右中到正面（存酒的地方），招牌杆立在右后、木牌挑向院心上空；
 * 三棵松拢在后排，零星碎石填空位。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：帐篷半径 0.36、高 0.86；
 * 招牌杆 0.92 越过帐篷脊，是这院的天际线标志，其余家当都贴地。
 * 三件主件（帐 / 桌凳 / 招牌）沿视线轴摆开，四个方位看过去都不叠。
 */
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { BarrelSpot } from '@src/game/models/kit/primitives'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TreeItem } from '@src/game/models/types'

/** 帐篷：居中偏后，门朝左前、正对桌凳；`living` 档 */
export const TENT: TentShape = {
  x: 0.06,
  z: -0.26,
  radius: 0.36,
  height: 0.86,
  sides: 12,
  poles: 6,
  yaw: 0.5,
}

/** 桌凳：一张厚板桌配两条长凳，长桌绕 `yaw` 摆 */
export interface TableSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/** 桌凳：左前，长桌斜着横过左面镜头 */
export const TABLE: TableSpot = { x: -0.38, z: 0.22, yaw: 0.55 }

/** 立着的酒桶：右中，桶口有盖 */
export const BARREL: BarrelSpot = { x: 0.5, z: 0.12, radius: 0.1, height: 0.19, top: 'lid' }

/** 横倒的酒桶：右前，端面朝着正面镜头（躺姿沿 x 轴） */
export const BARREL_LYING: BarrelSpot = {
  x: 0.55,
  z: 0.42,
  radius: 0.085,
  height: 0.21,
  lying: true,
}

/** 酒坛：正面偏右，与酒桶一处存酒 */
export const JAR = { x: 0.26, z: 0.56 }

/** 小坛：大坛旁边的一只；桌上的小壶用同一只缩小 */
export const JAR_SMALL = { x: 0.34, z: 0.44 }

/** 接酒的木杯：立桶的出酒嘴底下 */
export const TAP_MUG = { x: 0.68, z: 0.12 }

/** 半杯酒：搁在横倒的桶面上，像是刚有人放下 */
export const BARREL_MUG = { x: 0.48, z: 0.38 }

/** 院口的酒牌：两块板架成 A 字，立在进院的口子上 */
export const A_FRAME = { x: -0.02, z: 0.62, yaw: 0.3 }

/** 招牌：一根杆挑一条短臂，木牌吊在臂下；`yaw` 是挑臂伸出的方向 */
export interface SignSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly height: number
  readonly arm: number
}

/** 招牌杆：右后贴着格边，杆高越过帐篷脊，牌挑向院心 */
export const SIGN: SignSpot = { x: 0.72, z: -0.34, yaw: 2.2, height: 0.92, arm: 0.26 }

/** 碎石：填空位的五块小石头 */
export const PEBBLES: readonly { readonly x: number; readonly z: number; readonly radius: number }[] = [
  { x: -0.7, z: 0.06, radius: 0.05 },
  { x: 0.08, z: 0.66, radius: 0.045 },
  { x: -0.26, z: -0.6, radius: 0.05 },
  { x: -0.74, z: -0.3, radius: 0.045 },
  { x: 0.78, z: 0.18, radius: 0.04 },
  { x: 0.2, z: 0.7, radius: 0.04 },
]

/** 木栏：贴边 0.78，左右各一段，正面与背面开口 —— 进院喝酒的口子要留出来 */
export const FENCE = {
  radius: 0.78,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 3 },
    { from: -35, to: 35, posts: 3 },
  ],
} satisfies FenceShape

/**
 * 场边的三棵松：左后、右后、正后，只贴栏边站 —— 全部比帐篷矮一截。
 * 换季跟着变色、起风会摆。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.56,
    z: -0.56,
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
    x: 0.5,
    z: -0.6,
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
    x: -0.12,
    z: -0.72,
    scale: 0.4,
    yaw: 3.9,
    tone: 0,
    variant: 2,
    bendX: 0.03,
    bendZ: 0.02,
    swayPhase: 4.1,
    swayAmp: 0.05,
    swayRate: 2.2,
  },
]
