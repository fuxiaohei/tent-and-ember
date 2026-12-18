/**
 * 市场的布局：一顶精致帐篷（`living` 档）居中偏后当主帐，一座小货摊在左前、
 * 火堆在右前、招牌小旗在右后；果箱与藤筐贴边各据一角，木栏只拦左右两侧，三棵松贴栏站着。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：帐篷半径 0.37、高 0.88；
 * 货摊只有帐篷一半高：四柱一方台一顶双坡布棚。
 * 四件主体沿格边松散摆开，家当只填空位，四个方位看过去都不叠。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { FlagpoleShape } from '@src/game/models/parts/flagModel'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import type { CampFireSpot } from '@src/game/models/buildings/campModel'
import type { BasketSpot } from '@src/game/models/buildings/plantationStyle'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'
import type { CrateSpot } from '@src/game/models/buildings/warehouseStyle'

/** 帐篷：居中偏后，门朝 +z 正对火堆；`living` 档 —— 三道腰带、两道花边、门旁一枚赤陶圆牌 */
export const TENT: TentShape = {
  x: 0,
  z: -0.18,
  radius: 0.37,
  height: 0.88,
  sides: 12,
  poles: 6,
  yaw: 0.15,
}

/** 一座货摊：中心与朝向（yaw 0 = 摆台朝 +z） */
export interface StallSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/** 货摊的共用尺寸：四柱一方台一顶双坡布棚，个头只有帐篷的一半高 */
export const STALL = {
  width: 0.36,
  depth: 0.26,
  postRadius: 0.015,
  postHeight: 0.4,
  counterY: 0.18,
  counterDepth: 0.11,
} as const

/** 货摊：左前一座，台面朝右前亮给正面的镜头 */
export const STALLS: readonly StallSpot[] = [{ x: -0.48, z: 0.3, yaw: -0.55 }]

/** 火堆：右前，与左前的货摊一左一右拱着帐篷门口 */
export const FIRE: CampFireSpot = { x: 0.36, z: 0.5, baseY: 0.06 }

/** 招牌小旗：右后一根长杆贴着格边站，杆高越过帐篷脊 —— 市场的天际线标志，旗面朝格边伸 */
export const SIGNPOLE: FlagpoleShape = { x: 0.7, z: -0.34, height: 1.02, length: 0.32, yaw: -1.3 }

/** 果箱：右侧边两只，箱顶摆着果 */
export const CRATES: readonly CrateSpot[] = [
  { x: 0.59, z: 0.285, size: 0.19, yaw: 0.3, y: 0 },
  { x: 0.56, z: 0.06, size: 0.16, yaw: -0.25, y: 0 },
]

/** 藤筐：正面一只、左边一只，把摊与火之间的空位填开 */
export const BASKETS: readonly BasketSpot[] = [
  { x: -0.06, z: 0.68, radius: 0.085, height: 0.095, produce: 3 },
  { x: -0.69, z: -0.05, radius: 0.078, height: 0.086, produce: 2 },
]

/** 木栏：左右各一段，正面与背面开口 —— 顾客进出的口子要留出来 */
export const FENCE = {
  radius: 0.84,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 3 },
    { from: -35, to: 35, posts: 3 },
  ],
} satisfies FenceShape

/**
 * 场边的三棵松：左后、右后、正后，只贴栏边站 —— 全部比帐篷矮一截。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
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
    x: 0.0,
    z: -0.72,
    scale: 0.32,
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

/**
 * 市场这顶帐篷：帆布整顶换成金色，三道腰带与门旁圆牌换铁黑，花边留米白 ——
 * 金是招牌，铁黑是绑带，都是摊子上真会有的东西。
 */
export const MARKET_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#f7cc62'),
  canvasShade: new Color('#e3ad3c'),
  canvasDeep: new Color('#c48820'),
  trim: new Color('#fff2d4'),
  band: new Color('#b93a24'),
  rope: PALETTE.rope,
  accent: [new Color('#c53a24'), new Color('#fff2d4')],
})
