/**
 * 渔场的布局：整格铺一块六边形木台，帐篷立在台子后侧，木栏当低矮的护栏只拦左右两侧；
 * 右前晾着一张渔网，左前码着鱼箱，前缘几根系缆桩上绕着绳 —— 台子本身就是「院子」。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：木台外接圆 0.84、护栏 0.78；
 * 帐篷半径 0.36、高 0.86，比陆上的几顶小一号 —— 台面要让给渔网和鱼箱。
 * 台子漂在水面上，所以没有树：三棵小树的位置换成三根系缆桩。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：居中偏后，门朝 45° 镜头；`work4` 档 —— 宽腰带提到肩下，最像干活的棚 */
export const TENT: TentShape = {
  x: 0,
  z: -0.16,
  radius: 0.36,
  height: 0.86,
  sides: 12,
  poles: 6,
  yaw: -0.45,
}

/** 木台：外接圆、台面厚度、边缘压条多宽 */
export const DECK = { radius: 0.84, thickness: 0.02, edge: 0.07 } as const

/** 护栏：两段矮栏，正面与背面留出上下台的口子 */
export const RAIL = {
  radius: 0.78,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 4 },
    { from: -35, to: 35, posts: 4 },
  ],
} satisfies FenceShape

/** 晾网架：两根立柱、一根横梁，网挂在梁下；`yaw` 让网面朝向镜头 */
export const NET = { x: 0.5, z: 0.14, yaw: -0.6, width: 0.36, height: 0.32 } as const

/** 晒鱼架：两根矮柱拉一根绳，三条鱼倒挂在绳上 */
export const DRY = { x: -0.52, z: 0.02, yaw: 0.55, width: 0.3, height: 0.34 } as const

/** 鱼箱：位置与朝向；箱盖敞着，鱼尾巴露在外头 */
export const BOXES: readonly { readonly x: number; readonly z: number; readonly yaw: number }[] = [
  { x: -0.3, z: 0.46, yaw: 0.35 },
  { x: -0.14, z: 0.56, yaw: 0.85 },
  { x: 0.62, z: 0.34, yaw: 0.15 },
]

/** 渔获堆：摊在台面上的几条鱼，`tone` 换一下深浅 */
export const CATCH: readonly { readonly x: number; readonly z: number; readonly yaw: number; readonly tone: 0 | 1 }[] = [
  { x: 0.14, z: 0.56, yaw: 0.2, tone: 0 },
  { x: 0.26, z: 0.64, yaw: 1.1, tone: 1 },
  { x: 0.18, z: 0.68, yaw: 0.7, tone: 0 },
  { x: 0.3, z: 0.5, yaw: -1.2, tone: 0 },
]

/** 鱼桶：台面右前一只，桶里插着两条鱼 */
export const BARREL = { x: 0.44, z: 0.46, radius: 0.07, height: 0.2 } as const

/** 系缆桩：前缘三根，绳绕了两圈 */
export const BOLLARDS: readonly { readonly x: number; readonly z: number }[] = [
  { x: 0.62, z: 0.4 },
  { x: 0.74, z: 0.16 },
  { x: 0.28, z: 0.64 },
]

/**
 * 渔场这顶帐篷：帆布换成淡水蓝，腰带与花边留原来的赤陶与米白 ——
 * 这座建筑整格泡在湖里，蓝是它的底色，暖色只当点缀。
 */
export const FISHERY_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#d2edf3'),
  canvasShade: new Color('#86cbdb'),
  canvasDeep: new Color('#59a6bb'),
  trim: new Color('#ffe6b0'),
  band: new Color('#de6c44'),
  rope: PALETTE.rope,
})
