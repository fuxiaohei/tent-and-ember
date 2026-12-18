/**
 * 熏鱼坊的布局：一顶精致帐篷（`living` 档）居中偏后当主帐，熏炉在正前偏左、
 * 熏鱼架在左中、烧鱼堆在右前（烟从这里冒）、鱼箱在左前、陶罐与柴堆垫在正面；
 * 四棵树（两松两圆冠）拢在后排，零星碎石填空位。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：帐篷半径 0.36、高 0.86；
 * 熏鱼架的横梁（0.5）与烧鱼堆的架杆（0.44）是第二档高，其余家当都贴地。
 * 三件主件（帐 / 熏炉 / 烧鱼堆）沿视线轴摆开，四个方位看过去都不叠。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { CampFireSpot } from '@src/game/models/buildings/campModel'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import type { LogStackSpot } from '@src/game/models/parts/lumberWood'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：居中偏后，门朝左前、正对熏炉；`living` 档 —— 三道腰带、两道花边、门旁一枚赤陶圆牌 */
export const TENT: TentShape = {
  x: 0.1,
  z: -0.26,
  radius: 0.36,
  height: 0.86,
  sides: 12,
  poles: 6,
  yaw: 0.55,
}

/** 熏炉：短圆木叠的圆筒，火口朝向就是 yaw */
export interface KilnSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly radius: number
  readonly height: number
}

/** 熏炉：正前偏左，火口朝着左前 */
export const KILN: KilnSpot = { x: -0.36, z: 0.18, yaw: -0.55, radius: 0.115, height: 0.26 }

/** 熏鱼架：两根立柱撑起上下两根横梁，鱼倒挂在梁上，底下一口没点火的火塘 */
export interface RackSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly width: number
  readonly height: number
}

/** 熏鱼架：左中，横梁斜着横过左面镜头 */
export const RACK: RackSpot = { x: -0.62, z: -0.2, yaw: 0.35, width: 0.5, height: 0.5 }

/** 烧鱼堆：石圈火塘 + 两根叉口立柱架一根横杆，鱼吊在火上；烟的根就在火上 */
export interface RoastSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly poleHeight: number
}

/** 烧鱼堆：右前，架杆斜着横过正面镜头 */
export const ROAST: RoastSpot = { x: 0.5, z: 0.42, yaw: -0.6, poleHeight: 0.44 }

/** 烧鱼堆那堆火：火苗、光池与烟都从这个点冒 */
export const FIRE: CampFireSpot = { x: ROAST.x, z: ROAST.z, baseY: 0.06 }

/** 烟根：火上、鱼之间 */
export const SMOKE_ROOT = { x: ROAST.x, y: 0.36, z: ROAST.z }

/** 鱼箱：左前，与渔场同款敞口矮木箱 */
export const FISH_BOX = { x: -0.4, z: 0.58, yaw: 0.85 }

/** 陶罐：正面，半人高都不到的一只 */
export const JAR = { x: -0.1, z: 0.62 }

/** 柴堆：右前偏中，只码一排两根 */
export const LOG_STACK: LogStackSpot = {
  x: 0.16,
  z: 0.68,
  yaw: -1.15,
  rows: [2],
  length: 0.2,
  radius: 0.03,
}

/** 碎石：填空位的四块小石头 */
export const PEBBLES: readonly { readonly x: number; readonly z: number; readonly radius: number }[] = [
  { x: -0.78, z: 0.32, radius: 0.05 },
  { x: 0.78, z: 0.1, radius: 0.055 },
  { x: 0.3, z: -0.66, radius: 0.045 },
  { x: -0.3, z: -0.6, radius: 0.05 },
]

/**
 * 场边的树：两棵松与两棵圆冠混着站后排（圆冠是 `treeModel.ts` 的 variant 2、
 * 松是 variant 0/1），全部比帐篷矮一截，只填主件之外的空位。
 * 换季跟着变色、起风会摆。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.14,
    z: -0.8,
    scale: 0.58,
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
    x: 0.62,
    z: -0.58,
    scale: 0.52,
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
    x: -0.84,
    z: 0.02,
    scale: 0.42,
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
    x: 0.88,
    z: -0.12,
    scale: 0.38,
    yaw: 1.2,
    tone: 1,
    variant: 2,
    bendX: -0.02,
    bendZ: -0.01,
    swayPhase: 2.6,
    swayAmp: 0.045,
    swayRate: 2.4,
  },
]

/**
 * 熏鱼坊这顶帐篷：帆布换成比渔场更灰一档的淡水蓝，三道腰带与门旁圆牌换淡火焰红 ——
 * 蓝是鱼与水，红是炉膛，花边仍是原来的米白。
 */
export const SMOKEHOUSE_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#d9e8e8'),
  canvasShade: new Color('#98bec6'),
  canvasDeep: new Color('#6f9aa4'),
  trim: new Color('#ffe2a8'),
  band: new Color('#e06a44'),
  rope: PALETTE.rope,
})
