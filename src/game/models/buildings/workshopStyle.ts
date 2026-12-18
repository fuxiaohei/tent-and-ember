/**
 * 工坊的布局：铁矿变工具的活 —— 打铁的家当围着中间的铁砧摆：
 * 右后是矮灶（矿石在灶里烧软），左前是工作台（装柄、修整），
 * 右前立着工具架（打好的工具挂着），左边一只矿石筐接住从采矿场运来的料。
 * 帐篷是干活棚，门朝 +x，比砖窑那顶大一档（这顶唱日常的主角）。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：工具架连挂着的家伙约 0.5 高，天际线低于帐篷顶；
 * 家当按四宫格视线沿轴摆，铁砧前留出抡锤的位置，四个方位看过去都不叠。
 *
 * 数值只写一份；构件画法在 `workshopModel.ts`，共用图元在 `kit/`。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：干活棚兼住处 —— 门朝 +x（315° 视角的右上偏后） */
export const TENT: TentShape = {
  x: -0.3,
  z: -0.34,
  radius: 0.3,
  height: 0.68,
  sides: 12,
  poles: 6,
  yaw: 0,
}

/**
 * 工坊这顶帐篷的配色：奶白帆布 + 砖红的裙边与腰带 ——
 * 石铁地的两座（砖窑、工坊）同源，跟采土场的暖赭一脉。
 */
export const WORKSHOP_TENT: TentFabric = tentFabricOf({
  canvas: PALETTE.canvas,
  canvasShade: new Color('#cc8352'),
  canvasDeep: new Color('#9e5c36'),
  trim: new Color('#ffdc8a'),
  band: new Color('#a84c2c'),
  rope: PALETTE.rope,
})

/** 木栏：前后各一段，左右开口（跟砖窑的左右两段错开） */
export const FENCE = {
  radius: 0.82,
  height: 0.18,
  sections: [
    { from: 55, to: 125, posts: 4 },
    { from: -125, to: -55, posts: 4 },
  ],
} satisfies FenceShape

/** 矮灶：右后，矿石烧软的地方。灶膛朝 +x */
export const FORGE = {
  x: 0.44,
  z: -0.3,
  yaw: 0.35,
  /** 灶台面高 */
  top: 0.17,
} as const

/** 铁砧：居中，整座建筑的干活位。砧面朝 +x（锤子落在这一侧） */
export const ANVIL = {
  x: 0.06,
  z: 0.12,
  yaw: 0.7,
} as const

/** 工作台：左前，装柄修整的活 */
export const BENCH = {
  x: -0.46,
  z: 0.36,
  yaw: -0.2,
} as const

/** 工具架：右前，打好的工具挂着 —— 这就是「工具」这种资源的样子 */
export const RACK = {
  x: 0.5,
  z: 0.36,
  yaw: -0.5,
} as const

/** 矿石筐：左边，接住采矿场运来的铁矿石 */
export const BASKET = { x: -0.58, z: 0.02, radius: 0.105, height: 0.15 } as const

/**
 * 场边的三棵松：贴栏边站，中间两棵高、边上一棵矮，
 * 工坊自家的摆位，不与其它建筑重复。树下有伐过的树墩（工具柄的木料）。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.74,
    z: -0.42,
    scale: 0.46,
    yaw: 2.4,
    tone: 1,
    variant: 0,
    bendX: 0.018,
    bendZ: -0.012,
    swayPhase: 1.2,
    swayAmp: 0.036,
    swayRate: 2.3,
  },
  {
    x: 0.12,
    z: -0.72,
    scale: 0.4,
    yaw: 5.1,
    tone: 0,
    variant: 1,
    bendX: -0.022,
    bendZ: 0.018,
    swayPhase: 3.9,
    swayAmp: 0.046,
    swayRate: 2.7,
  },
  {
    x: 0.74,
    z: 0.06,
    scale: 0.32,
    yaw: 1.1,
    tone: 1,
    variant: 1,
    bendX: 0.014,
    bendZ: 0.024,
    swayPhase: 0.4,
    swayAmp: 0.05,
    swayRate: 2.1,
  },
]

/** 伐过的树墩：工具柄的木料，立在工作台与矿石筐之间 */
export const STUMP = { x: -0.3, z: -0.06 } as const

/** 打好的铁料色：烧红的坯料是这座建筑的点缀色（从它加工的铁里取） */
export const HOT_IRON = new Color('#e8803e')

/** 冷铁：工具头、砧面的深铁色（暖深灰，不发蓝） */
export const IRON_DARK = new Color('#4e4a45')

/** 木柄色：工具柄、台面、架杆的暖木 */
export const WOOD = new Color('#b58454')
export const WOOD_DEEP = new Color('#8f623c')

/** 灶膛的煤色 */
export const COAL = new Color('#3c322c')
