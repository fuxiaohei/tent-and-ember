/**
 * 织坊的布局：织机是主角 —— 右前立着一架大木织机，左前是铺布裁布的案台，
 * 左后是干活棚，后侧一根晒布绳挂着刚下机的布；正前一只线筐。
 *
 * 方位按 315° 视角定：棚在左后，织机在右前，案台在左前，布绳沿左后栏边拉起。
 * 尺寸按一格地（HEX_SIZE = 1）量：棚半径 0.3、高 0.74；织机高 0.58，是场里最高的家当，
 * 案台 0.22 高；布绳柱高 0.42。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 织坊棚：门朝 45° 镜头，`work4` 档（高腰带 + 圆窗） */
export const TENT: TentShape = {
  x: -0.1,
  z: -0.3,
  radius: 0.3,
  height: 0.74,
  sides: 12,
  poles: 6,
  yaw: 0.25,
}

/** 织坊这顶棚的配色：燕麦绵羊毛帆布 + 灰褐腰带 —— 与牧场同一色系，只差一点冷灰 */
export const LOOM_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#faefd6'),
  canvasShade: new Color('#ecd8b3'),
  canvasDeep: new Color('#d4b88a'),
  trim: new Color('#f7ead2'),
  band: new Color('#b8a078'),
  rope: PALETTE.rope,
  accent: [new Color('#c9aa7f'), new Color('#f7ead2')],
})

/** 木栏：三面短栏，正面开口（织机与案台都朝正面摆） */
export const FENCE = {
  radius: 0.81,
  height: 0.18,
  sections: [
    { from: -40, to: 40, posts: 5 },
    { from: 140, to: 220, posts: 5 },
    { from: 250, to: 290, posts: 3 },
  ],
} satisfies FenceShape

/** 织机：右前的大木架，长边斜对镜头；布幅在架中挂下 */
export const LOOM = {
  x: 0.4,
  z: 0.1,
  yaw: -0.5,
  width: 0.3,
  height: 0.58,
  depth: 0.1,
} as const

/** 裁布案台：左前一张长桌，台面叠着几匹布 */
export const TABLE = {
  x: -0.24,
  z: 0.46,
  yaw: 0.25,
  width: 0.3,
  depth: 0.16,
  height: 0.22,
} as const

/** 案台上的布匹：中心在案台局部坐标的偏移，颜色取 `CLOTH_COLORS` 下标 */
export const CLOTH_BOLTS = [
  { along: -0.06, across: -0.02, yaw: 0.1, color: 0, layers: 2 },
  { along: 0.06, across: 0.02, yaw: -0.15, color: 1, layers: 2 },
  { along: 0.0, across: 0.05, yaw: 0.35, color: 2, layers: 1 },
] as const

/** 线筐：正前一只藤筐，里面装着几团染好的线 */
export const YARN_BASKET = { x: 0.08, z: 0.58, radius: 0.095, height: 0.14 } as const

/** 晒布绳：左后栏边两根立柱之间拉一道绳，挂着三幅刚织好的布 */
export const CLOTH_LINE = {
  from: { x: -0.62, z: -0.18 },
  to: { x: -0.58, z: 0.3 },
  height: 0.42,
  cloths: [
    { t: 0.18, length: 0.19, color: 0, stripe: 3 },
    { t: 0.5, length: 0.24, color: 2, stripe: 0 },
    { t: 0.82, length: 0.17, color: 1, stripe: 3 },
  ],
} as const

/** 织机与案台脚下踩实的土 */
export const LOOM_PATCHES = [
  { x: LOOM.x, z: LOOM.z, radius: 0.24, sides: 12, seed: 3 },
  { x: TABLE.x, z: TABLE.z, radius: 0.24, sides: 10, seed: 5 },
  { x: YARN_BASKET.x, z: YARN_BASKET.z, radius: 0.15, sides: 10, seed: 7 },
  {
    x: (CLOTH_LINE.from.x + CLOTH_LINE.to.x) / 2,
    z: (CLOTH_LINE.from.z + CLOTH_LINE.to.z) / 2,
    radius: 0.17,
    sides: 10,
    seed: 9,
  },
] as const

/** 布的四种本色：靛青 / 茜红 / 亚麻白 / 苔绿 */
export const CLOTH_COLORS = [
  new Color('#4f6f8f'),
  new Color('#b8664a'),
  new Color('#eadcba'),
  new Color('#7f9560'),
] as const

export const CLOTH_DARKS = [
  new Color('#3d5873'),
  new Color('#94503a'),
  new Color('#c9b994'),
  new Color('#62784a'),
] as const

/** 场边三棵松：左后、正后与右后，不挡织机与晒布绳 */
export const TREES: readonly TreeItem[] = [
  {
    x: 0.14,
    z: -0.72,
    scale: 0.4,
    yaw: 1.2,
    tone: 1,
    variant: 1,
    bendX: 0.018,
    bendZ: -0.012,
    swayPhase: 0.8,
    swayAmp: 0.04,
    swayRate: 2.3,
  },
  {
    x: 0.68,
    z: -0.42,
    scale: 0.42,
    yaw: 2.6,
    tone: 0,
    variant: 0,
    bendX: -0.02,
    bendZ: 0.014,
    swayPhase: 2.2,
    swayAmp: 0.036,
    swayRate: 2.6,
  },
  {
    x: -0.28,
    z: -0.68,
    scale: 0.34,
    yaw: 4.5,
    tone: 0,
    variant: 1,
    bendX: 0.022,
    bendZ: 0.018,
    swayPhase: 4.6,
    swayAmp: 0.048,
    swayRate: 2.8,
  },
]
