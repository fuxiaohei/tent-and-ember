/**
 * 种植园的布局：田当中一顶苗圃帐篷，帐篷立在后侧正中；
 * 左前一座两层的育苗架、右前一口水槽、正前一摞藤筐与摊在地上的红果、
 * 右后一架挂着果串的晾架 —— 田不在这一格里，家当只写「育苗、浇水、收、晾」。
 *
 * 方位按四宫格第一格（45°）的镜头定：屏幕右是 (+x, −z)，朝镜头是 (+x, +z)。
 * 每件都按一格地（`HEX_SIZE = 1`）量；帐篷半径 0.37、高 0.88，
 * 育苗架 0.41 高（含苗盘与嫩芽）不到帐篷的四分之三，晾架 1.02 高、越过帐篷脊；
 * 家当按视线沿轴摆，门前 45° 那条路留空。
 *
 * 帐篷复用 `tentModel.ts`、木栏复用 `kit/fence.ts` 的围栏；树是 `TreeItem`
 * （`treeModel.ts` 画，会风摆、会跟着换季变色），其余几何在 `plantationModel.ts` 里拼。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 帐篷：居中偏后，门朝 45° 镜头；`work5` 档 —— 两道低腰带、裙边剪齿、圆窗、宽光门洞 */
export const TENT: TentShape = {
  x: 0,
  z: -0.18,
  radius: 0.37,
  height: 0.88,
  sides: 12,
  poles: 6,
  yaw: -0.45,
}

/** 木栏：左右各一段，正面与背面开口 —— 田在那个方向，进出都从那走 */
export const FENCE = {
  radius: 0.82,
  height: 0.18,
  sections: [
    { from: 145, to: 215, posts: 4 },
    { from: -35, to: 35, posts: 4 },
  ],
} satisfies FenceShape

/**
 * 育苗架：两层板、四条腿，上下各摆三盘苗，脚边一摞空盘。
 * `yaw` 让架子的长边顺着 45° 画面的横向 —— 四个角里数第一格看得最清。
 */
export const BENCH = {
  x: -0.42,
  z: 0.28,
  yaw: -Math.PI / 4,
  width: 0.36,
  depth: 0.18,
  /** 两块层板的高度 */
  shelves: [0.16, 0.33],
  /** 每条腿上两段：细柱 + 顶上一圈垫木 */
  legRadius: 0.012,
} as const

/** 一只苗盘：沿层板长度方向摆开，槽里冒一排嫩芽 */
export interface TraySpot {
  /** 沿层板长度方向（架子的长边）的偏移 */
  readonly along: number
  /** 沿层板深度方向的偏移 */
  readonly across: number
}

/** 苗盘：上、下两层各三只，位置错开半格 */
export const TRAYS: readonly (readonly TraySpot[])[] = [
  [
    { along: -0.115, across: -0.03 },
    { along: 0, across: 0.02 },
    { along: 0.115, across: -0.02 },
  ],
  [
    { along: -0.115, across: 0.02 },
    { along: 0, across: -0.025 },
    { along: 0.115, across: 0.015 },
  ],
]

/** 盘里那排嫩芽：每只盘四株，株距、粗细都错开一点 */
export const SPROUTS = { count: 4, spacing: 0.026, radius: 0.0115, height: 0.042 } as const

/** 架脚边那一摞空苗盘：`count` 只叠着放，每只只转一点点 */
export const TRAY_STACK = {
  x: -0.27,
  z: 0.02,
  count: 5,
  thickness: 0.019,
} as const

/**
 * 水槽：四块槽帮围出来的方槽，水面离口沿两指；长边斜对着 45° 镜头，能同时看到长帮与一个端头。
 * 位置在右前，跟左前的育苗架分在门路两侧。
 */
export const TROUGH = {
  x: 0.54,
  z: 0.08,
  yaw: -1.15,
  length: 0.34,
  width: 0.16,
  wall: 0.016,
  height: 0.13,
  /** 水面比口沿低这么多，35° 看下去才是一口槽、不是一块蓝板 */
  waterDrop: 0.03,
} as const

/** 一只藤筐：中心、上口半径、高、里面装几件果 */
export interface BasketSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
  readonly produce: number
}

/** 藤筐：正前一摞两只，大的装满、小的只装半下 */
export const BASKETS: readonly BasketSpot[] = [
  { x: -0.1, z: 0.62, radius: 0.09, height: 0.1, produce: 6 },
  { x: 0.08, z: 0.68, radius: 0.07, height: 0.085, produce: 5 },
]

/** 筐边摊着的几颗红果：`level` 0 落在地上、1 压在上面那一层 */
export const FRUIT_PILE: readonly { readonly x: number; readonly z: number; readonly radius: number; readonly level: 0 | 1 }[] = [
  { x: -0.3, z: 0.53, radius: 0.03, level: 0 },
  { x: -0.25, z: 0.58, radius: 0.027, level: 0 },
  { x: -0.29, z: 0.6, radius: 0.025, level: 0 },
  { x: -0.27, z: 0.56, radius: 0.028, level: 1 },
]

/**
 * 晾架：两根立柱、一根横梁，梁上爬着藤叶、梁下挂着两串收下来的果 ——
 * 一格里最高的天际线标志，越过帐篷脊。柱脚贴着右侧栅栏线站，梁顺着画面的横向（与水槽同轴）。
 */
export const RACK = {
  /** 两根柱脚 */
  posts: [
    { x: 0.46, z: -0.2 },
    { x: 0.62, z: -0.36 },
  ],
  height: 1.02,
  postRadius: 0.014,
  beamRadius: 0.011,
  /** 梁上的藤叶：`t` 沿梁（0=靠第一根柱，1=靠第二根），`radius` 是鼓起来多大 */
  vines: [
    { t: 0.16, radius: 0.052 },
    { t: 0.5, radius: 0.066 },
    { t: 0.84, radius: 0.048 },
  ],
  /** 梁下挂的果串：`t` 沿梁，`drop` 是垂下来多长，`count` 是串上几颗 */
  bunches: [
    { t: 0.3, drop: 0.15, count: 3 },
    { t: 0.64, drop: 0.19, count: 3 },
  ],
} as const

/** 场边的三棵松：左后、右后、左前，只贴栏边站 —— 全部比帐篷矮一截 */
export const TREES: readonly TreeItem[] = [
  {
    x: -0.56,
    z: -0.5,
    scale: 0.46,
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
    x: 0.56,
    z: -0.52,
    scale: 0.42,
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
    x: -0.7,
    z: 0.02,
    scale: 0.32,
    yaw: 3.8,
    tone: 1,
    variant: 1,
    bendX: 0.03,
    bendZ: 0.02,
    swayPhase: 4.2,
    swayAmp: 0.05,
    swayRate: 2.2,
  },
]

/**
 * 种植园这顶帐篷：帆布换成淡果红（莓果那一档），竖缝 / 齿饰 / 门顶收口 / 补丁换深绿，
 * 腰带与花边留原来的赤陶与米白 —— 红是果子，绿是叶子，暖色是原来那套。
 */
export const PLANTATION_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#f3ada0'),
  canvasShade: new Color('#e48374'),
  canvasDeep: new Color('#b85a50'),
  trim: new Color('#ffe4a8'),
  band: new Color('#b5483a'),
  rope: PALETTE.rope,
})
