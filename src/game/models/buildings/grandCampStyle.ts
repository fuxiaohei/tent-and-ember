/**
 * 大营（基础营地的升级）的布局：两格打通成一进院 —— 主格就是基础营地本体
 * （帐篷 / 火堆 / 旗 / 图腾柱全部沿用 `campStyle.ts` 的数）；隔壁那格是它的附属院子：
 * 一顶中等帐篷、一堆干草、一座小货摊、一口还没点的石火塘，几棵小松。
 *
 * 围栏是折线、贴着两格的外沿走，**在角上接成一条线**：后线沿主格西北 + 东北、
 * 附属格西北 + 东北四条边一直拉到东头；前线从主格东南经两格之间的角（B）拉到附属格西南 ——
 * 两格的栏在 B 角相接、在 A 角（后线中段）穿过，院门就是两格之间那条开着的边。
 *
 * 附属帐比主帐低一头，蓝绿腰带与主院的门毯同色。
 *
 * 数值只写一份；构件的画法（干草堆、货摊、院落阴影）在 `grandCampModel.ts` 里，
 * 共用的图元在 `kit/`，围栏的折线画法在 `kit/fence.ts`。
 */
import { BASE_FABRIC, TURQUOISE } from './campStyle'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'
import { TILE_STEP_X } from '@src/game/models/kit/geometry'
import type { FenceLineShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'

/** 隔壁那格附属院子的格心：主格是格心原点 */
export const ANNEX_X = TILE_STEP_X

/**
 * 后线：两格的后沿接成一条折线（主格西北 → 东北 → A 角 → 附属格西北 → 东北）。
 * 转折点都贴着格边往里收 0.06；A 角在两格的公共边上，朝缝里收。
 */
export const BACK_FENCE = {
  points: [
    { x: -0.81, z: -0.47 },
    { x: 0, z: -0.94 },
    { x: 0.866, z: -0.44 },
    { x: ANNEX_X, z: -0.94 },
    { x: 2.55, z: -0.47 },
  ],
  posts: 3,
  height: 0.18,
} satisfies FenceLineShape

/**
 * 前线：主格东南 → B 角（两格公共边的下角）→ 附属格西南。
 * 与后线在 B 角相接，「两格的栏互相呼应」就靠这两条线的角。
 */
export const FRONT_FENCE = {
  points: [
    { x: 0, z: 0.94 },
    { x: 0.866, z: 0.44 },
    { x: ANNEX_X, z: 0.94 },
  ],
  posts: 3,
  height: 0.18,
} satisfies FenceLineShape

/** 附属格东沿的一小段短栏：只拦半条边，其余都开着 */
export const STUB_FENCE = {
  points: [
    { x: 2.54, z: -0.28 },
    { x: 2.54, z: 0.12 },
  ],
  posts: 3,
  height: 0.18,
} satisfies FenceLineShape

export const LINES = [BACK_FENCE, FRONT_FENCE, STUB_FENCE] as const
export const ANNEX_FABRIC = tentFabricOf({
  ...BASE_FABRIC, band: TURQUOISE, accent: [BASE_FABRIC.canvasShade, BASE_FABRIC.canvas],
})
export const ANNEX_VARIANT = 'home'
export const ROLL_ANGLE = 1.36
export const TENT2: TentShape = {
  x: ANNEX_X - 0.15,
  z: -0.235,
  radius: 0.345,
  height: 0.68,
  sides: 12,
  poles: 5,
  yaw: -Math.PI / 12,
}

/** 草垛在通道边，货摊朝向前侧开口。 */
export const HAY = { x: ANNEX_X - 0.5, z: 0.24, yaw: 0.35 } as const
export const STALL = { x: ANNEX_X + 0.435, z: 0.033, yaw: -0.71 } as const

/** 石火塘：石头围好了、还没点 —— 与主格的火堆一唱一和（圈的大小由 `pushFireRing` 一处定） */
export const HEARTH2 = { x: ANNEX_X - 0.115, z: 0.53, baseY: 0.06 } as const

/** 火塘边的两根柴：劈好的，平码在塘边 */
export const HEARTH2_LOGS = { x: ANNEX_X + 0.23, z: 0.57, yaw: 0.1 } as const

/**
 * 附属格三棵小松：全在东半边（帐篷与草筐在西半边），比主格的幼树小一号。
 * 数据就是树的摆位，画法与地图的林子同一套（`treeModel.ts`），换季跟着变色。
 */
export const TREES: readonly TreeItem[] = [
  {
    x: ANNEX_X + 0.36,
    z: -0.51,
    scale: 0.4,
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
    x: ANNEX_X + 0.63,
    z: -0.32,
    scale: 0.29,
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
    x: ANNEX_X + 0.54,
    z: 0.46,
    scale: 0.28,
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

/** 从主帐门毯绕过草垛，踏石穿过两格之间的开口。 */
export const PEBBLES = [
  { x: 0.53, z: 0.23, size: 0.078 },
  { x: 0.68, z: 0.155, size: 0.068 },
  { x: 0.835, z: 0.09, size: 0.08 },
  { x: 0.97, z: 0.014, size: 0.056 },
  { x: 1.105, z: -0.034, size: 0.068 },
] as const
