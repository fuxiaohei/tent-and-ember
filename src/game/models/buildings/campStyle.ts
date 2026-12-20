/**
 * 基础营地的布局：帐篷多大、两段木栏拉到哪儿、火堆 / 旗杆 / 图腾柱在哪、栏里几棵树。
 *
 * 布局是松的：木栏只拦左右两侧、贴着格边（半径 0.78），正面与背面都开着；
 * 帐篷居中偏后、火堆正前、旗杆左前、图腾柱正右，三棵幼树在栏内躲着帐篷两侧。
 * 家当之间都留出半个格子的空当，四个方位角看过去不是一堆东西挤成一团。
 *
 * 摆放按四宫格的视线来：四个方位角只看两个视线轴（1,1）与 (1,-1)，
 * 两件东西的差量越接近坐标轴，四个面上都分得开；差量走对角线就必然有某一面被挡住。
 * 木栏半径 0.78 落在六边形内切圆 0.866 以内，都在一格地（`HEX_SIZE = 1`）里。
 *
 * 数值只写一份；共用构件的画法（围石圈、旗杆底座、营地阴影）在 `campModel.ts` 里，
 * 共用的图元在 `kit/`，图腾柱在 `totemModel.ts`。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { WOOD_FENCE, type FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：居中偏后，门朝 +z；十二面锥，细节都花在它身上（画法见 `tentModel.ts`） */
export const TENT: TentShape = {
  x: -0.04,
  z: -0.26,
  radius: 0.36,
  height: 0.88,
  sides: 12,
  poles: 6,
}
/**
 * 木栏：两段短栏，各四根带帽的桩 + 两道横杆。
 * 左段从 145° 拉到 215°、右段从 -35° 拉到 35°（0° 是 +x、90° 是 +z）——
 * 正面（进门那面）与背面都空着。
 */
export const FENCE = {
  radius: 0.78,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 4 },
    { from: -35, to: 35, posts: 4 },
  ],
} satisfies FenceShape
/** 火堆：正前，进门就是它 */
export const FIRE = { x: 0.08, z: 0.5, baseY: 0.06 } as const
/** 旗杆：左前，旗面向 +x 伸出（越过帐篷门口），整体绕杆转一点，别正对着格子边 */
export const FLAGPOLE = { x: -0.44, z: 0.38, height: 1.16, length: 0.44, yaw: 0.78 } as const
/**
 * 图腾柱：正右，一根短桩顶一副带角的兽骨、脚下压一圈石头。
 * `height` 是地面到角尖，只及帐篷的四分之三 —— 它是地界的记号，不是第二主角。
 * `yaw` 把骨头脸朝向营地正面；画法见 `totemModel.ts`，粗细都按 `height` 取份。
 */
export const TOTEM = { x: 0.52, z: -0.14, height: 0.66, yaw: -0.35 } as const
/**
 * 栏内三棵幼树：躲在帐篷后面两侧与左前角，不给正门添堵。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const SAPLINGS: readonly TreeItem[] = [
  {
    // 同样躲开视线轴：贴着 (1,1) 轴在 45° 面板里会从帐篷顶上露头
    x: -0.56,
    z: -0.52,
    scale: 0.44,
    yaw: 0.8,
    tone: 1,
    variant: 1,
    bendX: 0.03,
    bendZ: -0.02,
    swayPhase: 0.6,
    swayAmp: 0.045,
    swayRate: 2.4,
  },
  {
    // 躲开视线轴：贴着帐篷正后方会从帐篷顶上戳出一尖绿
    x: 0.46,
    z: -0.58,
    scale: 0.36,
    yaw: 2.4,
    tone: 1,
    variant: 0,
    bendX: -0.02,
    bendZ: 0.04,
    swayPhase: 2.1,
    swayAmp: 0.038,
    swayRate: 2.8,
  },
  {
    x: -0.62,
    z: 0.62,
    scale: 0.34,
    yaw: 4.1,
    tone: 0,
    variant: 1,
    bendX: 0.04,
    bendZ: 0.02,
    swayPhase: 4.4,
    swayAmp: 0.052,
    swayRate: 2.1,
  },
]

/**
 * 扩建后的大营与大帐：象牙白帆布、深赤红腰带与黄铜花边。
 */
export const CAMP_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#fff1d2'),
  canvasShade: new Color('#f0d69a'),
  canvasDeep: new Color('#d8b06a'),
  trim: new Color('#ffc94a'),
  band: new Color('#c8281a'),
  rope: PALETTE.rope,
  accent: [new Color('#e0502c'), new Color('#fff1d2')],
})

/** 单格营地：门正对 45° 镜头，落在两道布缝正中。 */
export const BASE_TENT = {
  ...TENT, radius: 0.42, height: 0.92, yaw: -Math.PI / 4, windowAngle: 5 * Math.PI / 6,
} satisfies TentShape
export const BASE_FABRIC = tentFabricOf({
  canvas: new Color('#fff6dc'),
  canvasShade: new Color('#ffdf9e'),
  canvasDeep: new Color('#d9995c'),
  trim: new Color('#ffca4b'),
  band: new Color('#e74933'),
  rope: PALETTE.rope,
  accent: [new Color('#ff8051'), new Color('#ffcd72')],
})
export const BASE_POLE = { ...FLAGPOLE, height: 1.03, length: 0.46, yaw: 0.06 }
export const RAM_POST = { ...TOTEM, z: -0.285, height: 0.58, yaw: -0.57 }
export const BASE_TREES: readonly TreeItem[] = [
  { ...SAPLINGS[0]!, x: -0.5, z: -0.52, scale: 0.4 },
  { ...SAPLINGS[1]!, x: 0.41, z: -0.55, scale: 0.42 },
  { ...SAPLINGS[2]!, x: -0.53, z: 0.52, scale: 0.31 },
]
export const BASE_FENCE_TONE = { ...WOOD_FENCE, girth: 1.45, cap: PALETTE.endGrain, post: PALETTE.bark }
export const TURQUOISE = new Color('#219b94')
export const ROLL_ANGLE = 0.72
