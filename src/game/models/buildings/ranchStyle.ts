/**
 * 牧场的布局：牧野草甸上一圈羊栏围着剪毛棚、草垛、剪毛台、水槽与羊毛捆。
 *
 * 方位按 315° 视角定：棚在左后，草垛在右后，剪毛台在左前，水槽在右前，
 * 羊毛捆堆在正前；栏在正面留一个进出口，背面留一个小口。
 * 尺寸按一格地（HEX_SIZE = 1）量：棚半径 0.29、高 0.7，草垛三层叠到约 0.3，
 * 其余家当都贴地；件与件之间留出栏内走动的位置。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 剪毛棚：小号干活帐，门朝 45° 镜头，`work3` 档（圆窗 + 齿边） */
export const TENT: TentShape = {
  x: -0.22,
  z: -0.3,
  radius: 0.29,
  height: 0.7,
  sides: 12,
  poles: 6,
  yaw: 0.15,
}

/** 牧场这顶棚的配色：奶白绵羊毛帆布 + 燕麦色腰带 —— 与织坊同一色系，只差一点暖度 */
export const RANCH_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#fff7e6'),
  canvasShade: new Color('#f2e1c2'),
  canvasDeep: new Color('#dec59c'),
  trim: new Color('#f7ead2'),
  band: new Color('#c7a77b'),
  rope: PALETTE.rope,
  accent: [new Color('#d7b88c'), new Color('#f7ead2')],
})

/** 羊栏：两段弧栏，正面留一道进羊口，背面留一个小口 */
export const FENCE = {
  radius: 0.78,
  height: 0.17,
  sections: [
    { from: 75, to: 195, posts: 7 },
    { from: 220, to: 400, posts: 9 },
  ],
} satisfies FenceShape

/** 草垛：右下三层错开码起的方草垛，每层歇一个方向 */
export const HAYSTACK = { x: 0.46, z: -0.26, yaw: 0.2 } as const

/** 三层草垛：底 / 中 / 顶，`y` 是这一层底面的高度（从地面起） */
export const HAY_LAYERS = [
  { y: 0, size: [0.3, 0.11, 0.18], yaw: 0.1 },
  { y: 0.112, size: [0.25, 0.1, 0.16], yaw: 1.45 },
  { y: 0.214, size: [0.2, 0.09, 0.14], yaw: 0.35 },
] as const

/** 剪毛台：左前一张矮木台，台面铺着刚剪下的羊毛，搁着剪刀与梳子 */
export const BENCH = {
  x: -0.48,
  z: 0.24,
  yaw: 0.35,
  width: 0.3,
  depth: 0.17,
  height: 0.18,
} as const

/** 饮水槽：右前一口长木槽，长边斜对 45° 镜头 */
export const TROUGH = {
  x: 0.34,
  z: 0.34,
  yaw: -0.45,
  length: 0.3,
  width: 0.15,
  wall: 0.016,
  height: 0.11,
} as const

/** 羊毛捆：正前三捆扎好的羊毛，横卧着错开叠放 */
export const WOOL_BALES = [
  { x: -0.12, z: 0.47, yaw: 0.25, radius: 0.07, length: 0.23 },
  { x: 0.1, z: 0.53, yaw: 0.55, radius: 0.062, length: 0.2 },
  { x: -0.28, z: 0.57, yaw: -0.15, radius: 0.06, length: 0.19 },
] as const

/** 栏内外零星的草簇 */
export const HAY_TUFTS = [
  { x: -0.64, z: 0.42 },
  { x: 0.62, z: 0.46 },
  { x: -0.42, z: -0.55 },
  { x: 0.7, z: -0.02 },
] as const

/** 场边三棵松：左后、正后、右侧，拢在栏外的空位 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.64,
    z: -0.48,
    scale: 0.42,
    yaw: 0.8,
    tone: 0,
    variant: 1,
    bendX: 0.018,
    bendZ: -0.012,
    swayPhase: 0.6,
    swayAmp: 0.04,
    swayRate: 2.3,
  },
  {
    x: 0.14,
    z: -0.7,
    scale: 0.44,
    yaw: 2.4,
    tone: 1,
    variant: 0,
    bendX: -0.02,
    bendZ: 0.014,
    swayPhase: 2.1,
    swayAmp: 0.036,
    swayRate: 2.6,
  },
  {
    x: 0.68,
    z: 0.12,
    scale: 0.34,
    yaw: 4.3,
    tone: 1,
    variant: 1,
    bendX: 0.022,
    bendZ: 0.018,
    swayPhase: 4.4,
    swayAmp: 0.048,
    swayRate: 2.8,
  },
]
