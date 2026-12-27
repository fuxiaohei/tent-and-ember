/**
 * 帐篷的配方与剖面：帆布配色、形状与档位、做工表，以及锥面取点与吃风区间。
 */
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { TAU, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import type { TentInk } from './tentPalette'

export const C = PALETTE
export type TentEmblem = 'disc' | 'star' | 'pine' | 'flower' | 'parcel' | 'peak' | 'bricks' | 'hammer'

/** 一座帐篷的形状：位置、比例、圈数与支杆数 */
export interface TentShape {
  readonly x: number
  readonly z: number
  /** 底圈半径 */
  readonly radius: number
  readonly height: number
  /** 锥面的边数：面数越多越圆，十二面已读得出帆布的棱 */
  readonly sides: number
  /** 斜支杆的根数 */
  readonly poles: number
  /** 整顶绕 y 轴转多少：门、窗、补丁、徽记跟着转；缺省 0 = 门朝 +z */
  readonly yaw?: number
  /** 圆窗或方窗的方位角，随门一起转。 */
  readonly windowAngle?: number
}

/** 门朝哪儿（弧度）：支杆拉绳也让开这一面 */
export function tentDoorAngle(shape: TentShape): number {
  return Math.PI / 2 + (shape.yaw ?? 0)
}

/**
 * 帐篷的档位：住人、展出与干活。
 */
export type TentVariant =
  | 'family'
  | 'hearth'
  | 'forester'
  | 'quarry'
  | 'clay'
  | 'iron'
  | 'living'
  | 'home'
  | 'mini'
  | 'tall'
  | 'round'
  | 'painted'
  | 'work1'
  | 'work2'
  | 'work3'
  | 'work4'
  | 'work5'

/**
 * 一顶帐篷的做工：剖面、花边 / 纹饰、门、窗 —— 每档一行数据，画法共用一份。
 * 加一档新帐篷只往 `TENT_RECIPES` 里添一行，`pushTent` 不用改。
 */
interface TentRecipe {
  /** 剖面：从裙边到烟口的每一圈（t 与取调色板上的哪一档） */
  readonly rings: readonly { readonly t: number; readonly ink: TentInk }[]
  /** 绣上去的浅色花边：一排三角齿从 t0 升到 t1 */
  readonly valance?: readonly { readonly t0: number; readonly t1: number }[]
  /** 腰带下沿的纹饰：短竖纹 / 剪齿 / 麻绳箍（干活五档与圆帐、彩纹帐） */
  readonly trim?: 'strokes' | 'teeth' | 'rope'
  /** 纹饰挂在哪几道高度上（麻绳箍可以捆两道） */
  readonly trimTops?: readonly number[]
  /** 门：只留门洞 / 一根门轴杆 / 两根门框杆 */
  readonly door: 'plain' | 'hinge' | 'frame'
  /** 门洞的半宽（弧度） */
  readonly doorHalf: number
  /** 门框杆的粗细与齐到多高 */
  readonly doorPost: { readonly radius: number; readonly top: number }
  /** 帆布上那一面窗：没有 / 一方浅色窗布 / 一面深色圆窗 */
  readonly window?: 'square' | 'round'
  /** 门旁圆牌或门楣徽记 */
  readonly emblem?: TentEmblem
  /** 门帘的褶宽与卷布粗细倍率 */
  readonly drape?: number
  /** 帆布上缝着的补丁 */
  readonly patch?: boolean
  /** 拼布：缺省是带跳色的彩拼布；`'work'` 只用帆布本色 */
  readonly cloth?: 'work'
}

/**
 * 精致档的剖面：垂下的裙边 → 下腰带 → 帆布 → 中腰带 → 帆布 → 上细腰带 → 帆布 → 收口。
 * 三道腰带把一大片帆布断开，远看也有层次。
 */
const LIVING_RINGS: readonly { readonly t: number; readonly ink: TentInk }[] = [
  { t: 0, ink: 'canvasShade' },
  { t: 0.052, ink: 'canvasShade' },
  { t: 0.06, ink: 'band' },
  { t: 0.068, ink: 'canvasShade' },
  { t: 0.105, ink: 'canvas' },
  { t: 0.33, ink: 'canvas' },
  { t: 0.375, ink: 'band' },
  { t: 0.415, ink: 'canvas' },
  { t: 0.65, ink: 'canvas' },
  { t: 0.685, ink: 'band' },
  { t: 0.72, ink: 'canvas' },
  { t: 0.9, ink: 'canvasShade' },
]

const TRADES_TENT = {
  cloth: 'work',
  rings: [
    { t: 0, ink: 'canvasDeep' },
    { t: 0.055, ink: 'band' },
    { t: 0.16, ink: 'trim' },
    { t: 0.18, ink: 'canvas' },
    { t: 0.465, ink: 'band' },
    { t: 0.54, ink: 'trim' },
    { t: 0.565, ink: 'canvas' },
    { t: 0.79, ink: 'band' },
    { t: 0.9, ink: 'canvasShade' },
  ],
  valance: [{ t0: 0.055, t1: 0.13 }],
  door: 'frame',
  doorHalf: 0.25,
  doorPost: { radius: 0.011, top: 0.44 },
  drape: 1.65,
  window: 'round',
} as const satisfies TentRecipe

/**
 * 帐篷的做工表：剖面 / 花边 / 纹饰 / 门 / 窗各写一行数据，画法全共用。
 *
 * 腰带位置是「剖面」（`rings`），花边与纹饰挂在腰带边上，门洞宽窄写在 `doorHalf`。
 * `valance` 是绣上去的花边，`trim` 是沿腰带剪的纹饰。
 */
export const TENT_RECIPES: Record<TentVariant, TentRecipe> = {
  family: {
    rings: [
      { t: 0, ink: 'canvasDeep' },
      { t: 0.06, ink: 'band' },
      { t: 0.16, ink: 'trim' },
      { t: 0.186, ink: 'canvas' },
      { t: 0.49, ink: 'band' },
      { t: 0.565, ink: 'canvas' },
      { t: 0.8, ink: 'trim' },
      { t: 0.84, ink: 'band' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    valance: [{ t0: 0.06, t1: 0.125 }],
    door: 'frame',
    doorHalf: 0.24,
    doorPost: { radius: 0.01, top: 0.435 },
    drape: 1.6,
    window: 'round',
    emblem: 'flower',
  },
  forester: { ...TRADES_TENT, emblem: 'pine' },
  quarry: { ...TRADES_TENT, doorHalf: 0.28, emblem: 'peak' },
  clay: { ...TRADES_TENT, doorHalf: 0.27, emblem: 'bricks' },
  iron: { ...TRADES_TENT, doorHalf: 0.27, emblem: 'hammer' },
  /** 基础营地：金边赤陶裙、肩带、宽门与圆窗。 */
  hearth: {
    rings: [
      { t: 0, ink: 'canvasDeep' },
      { t: 0.048, ink: 'trim' },
      { t: 0.067, ink: 'band' },
      { t: 0.163, ink: 'trim' },
      { t: 0.18, ink: 'canvas' },
      { t: 0.48, ink: 'band' },
      { t: 0.55, ink: 'trim' },
      { t: 0.575, ink: 'canvas' },
      { t: 0.8, ink: 'band' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    valance: [{ t0: 0.067, t1: 0.14 }],
    door: 'frame',
    doorHalf: 0.245,
    doorPost: { radius: 0.011, top: 0.44 },
    drape: 1.85,
    emblem: 'star',
    window: 'round',
  },
  /** 精致档：三道腰带 + 两道花边 + 两根齐门高的门框杆 + 门旁一枚赤陶圆牌 */
  living: {
    rings: LIVING_RINGS,
    valance: [
      { t0: 0.105, t1: 0.19 },
      { t0: 0.685, t1: 0.72 },
    ],
    door: 'frame',
    doorHalf: 0.15,
    doorPost: { radius: 0.006, top: 0.46 },
    emblem: 'disc',
  },
  /** 家常档：两道腰带 + 一道花边 + 两根门框杆。 */
  home: {
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.05, ink: 'canvasShade' },
      { t: 0.06, ink: 'canvas' },
      { t: 0.35, ink: 'canvas' },
      { t: 0.382, ink: 'band' },
      { t: 0.415, ink: 'canvas' },
      { t: 0.66, ink: 'canvas' },
      { t: 0.692, ink: 'band' },
      { t: 0.725, ink: 'canvas' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    valance: [{ t0: 0.415, t1: 0.48 }],
    door: 'frame',
    doorHalf: 0.17,
    doorPost: { radius: 0.0055, top: 0.44 },
  },
  /** 小帐档：一道细腰带 + 一道花边 + 宽门洞（没有门框杆）—— 住人这一族里最小的那顶 */
  mini: {
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.06, ink: 'canvas' },
      { t: 0.36, ink: 'canvas' },
      { t: 0.39, ink: 'band' },
      { t: 0.42, ink: 'canvas' },
      { t: 0.78, ink: 'canvas' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    valance: [{ t0: 0.42, t1: 0.51 }],
    door: 'plain',
    doorHalf: 0.21,
    doorPost: { radius: 0.005, top: 0.4 },
  },
  /**
   * 高帐（展出档）：两道细腰带都提到肩上、腰下垂一道长花边 —— 瘦高的锥面把布拉得紧，
   * 窄门洞配两根齐门高的门框杆，像一顶讲究的行帐。
   */
  tall: {
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.055, ink: 'canvasShade' },
      { t: 0.07, ink: 'canvas' },
      { t: 0.52, ink: 'canvas' },
      { t: 0.55, ink: 'band' },
      { t: 0.58, ink: 'canvas' },
      { t: 0.8, ink: 'canvas' },
      { t: 0.83, ink: 'band' },
      { t: 0.86, ink: 'canvas' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    valance: [{ t0: 0.3, t1: 0.52 }],
    door: 'frame',
    doorHalf: 0.14,
    doorPost: { radius: 0.0055, top: 0.44 },
  },
  /**
   * 圆帐（展出档）：两道麻绳箍束住整块布、没有腰带；宽门洞 + 一面圆窗、一块补丁 ——
   * 矮胖的一顶，像帐篷改的窝棚。
   */
  round: {
    cloth: 'work',
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.1, ink: 'canvas' },
      { t: 0.45, ink: 'canvas' },
      { t: 0.48, ink: 'canvasShade' },
      { t: 0.51, ink: 'canvas' },
      { t: 0.8, ink: 'canvas' },
      { t: 0.845, ink: 'canvasDeep' },
      { t: 0.875, ink: 'canvas' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    trim: 'rope',
    trimTops: [0.22, 0.6],
    door: 'plain',
    doorHalf: 0.3,
    doorPost: { radius: 0.005, top: 0.36 },
    window: 'round',
    patch: true,
  },
  /**
   * 彩纹帐（展出档）：两道宽腰带（比别的档宽一倍）+ 腰下一圈短竖纹，
   * 门上一根门轴杆、一面方窗、一块补丁 —— 配暖色就是一顶彩帐。
   */
  painted: {
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.075, ink: 'canvas' },
      { t: 0.3, ink: 'canvas' },
      { t: 0.355, ink: 'band' },
      { t: 0.415, ink: 'canvas' },
      { t: 0.6, ink: 'canvas' },
      { t: 0.655, ink: 'band' },
      { t: 0.715, ink: 'canvas' },
      { t: 0.88, ink: 'canvasShade' },
    ],
    trim: 'strokes',
    trimTops: [0.355],
    window: 'square',
    door: 'hinge',
    doorHalf: 0.22,
    doorPost: { radius: 0.005, top: 0.38 },
    patch: true,
  },
  /** work1：一道宽腰带、腰下一圈短竖纹、光门洞、拼布只用本色 —— 最素的那顶 */
  work1: {
    cloth: 'work',
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.09, ink: 'canvas' },
      { t: 0.4, ink: 'canvas' },
      { t: 0.43, ink: 'band' },
      { t: 0.46, ink: 'canvas' },
      { t: 0.6, ink: 'canvas' },
      { t: 0.612, ink: 'canvasShade' },
      { t: 0.625, ink: 'canvas' },
      { t: 0.78, ink: 'canvas' },
      { t: 0.805, ink: 'canvasDeep' },
      { t: 0.85, ink: 'canvas' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    trim: 'strokes',
    trimTops: [0.43],
    door: 'plain',
    doorHalf: 0.19,
    doorPost: { radius: 0.005, top: 0.42 },
    patch: true,
  },
  work2: {
    rings: [
      { t: 0, ink: 'canvasDeep' },
      { t: 0.055, ink: 'band' },
      { t: 0.145, ink: 'trim' },
      { t: 0.17, ink: 'canvas' },
      { t: 0.465, ink: 'band' },
      { t: 0.545, ink: 'trim' },
      { t: 0.57, ink: 'canvas' },
      { t: 0.785, ink: 'band' },
      { t: 0.855, ink: 'canvasShade' },
      { t: 0.9, ink: 'canvasDeep' },
    ],
    valance: [{ t0: 0.055, t1: 0.12 }],
    trim: 'teeth',
    trimTops: [0.465],
    window: 'square',
    door: 'frame',
    doorHalf: 0.275,
    doorPost: { radius: 0.012, top: 0.44 },
    drape: 1.55,
    emblem: 'parcel',
  },
  /** work3：腰带下到裙边、顶上再加一道赤陶收口，腰下一圈麻绳箍，门是两根短门框 */
  work3: {
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.07, ink: 'canvas' },
      { t: 0.078, ink: 'band' },
      { t: 0.1, ink: 'canvas' },
      { t: 0.5, ink: 'canvas' },
      { t: 0.512, ink: 'canvasShade' },
      { t: 0.525, ink: 'canvas' },
      { t: 0.8, ink: 'canvas' },
      { t: 0.86, ink: 'band' },
      { t: 0.872, ink: 'canvasShade' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    // 两道绳箍：腰下一道、腰上一道 —— 渔场的绳是束布用的
    trimTops: [0.135, 0.62],
    trim: 'rope',
    window: 'round',
    door: 'frame',
    doorHalf: 0.2,
    doorPost: { radius: 0.005, top: 0.42 },
    patch: true,
  },
  /** work4：宽腰带提得最高（在肩下）、腰下一圈短竖纹，裙边上一道细腰，门上一根门轴杆 —— 渔场那顶 */
  work4: {
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.09, ink: 'canvas' },
      { t: 0.13, ink: 'canvas' },
      { t: 0.14, ink: 'band' },
      { t: 0.165, ink: 'canvas' },
      { t: 0.56, ink: 'canvas' },
      { t: 0.58, ink: 'band' },
      { t: 0.66, ink: 'canvas' },
      { t: 0.78, ink: 'canvas' },
      { t: 0.805, ink: 'canvasDeep' },
      { t: 0.85, ink: 'canvas' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    trim: 'strokes',
    trimTops: [0.58],
    door: 'hinge',
    doorHalf: 0.17,
    doorPost: { radius: 0.005, top: 0.42 },
    patch: true,
  },
  /** work5：两道带都压在腰线以下、下带剪一排齿、圆窗、光门洞 —— 种植园那顶 */
  work5: {
    rings: [
      { t: 0, ink: 'canvasShade' },
      { t: 0.06, ink: 'canvas' },
      { t: 0.15, ink: 'canvas' },
      { t: 0.162, ink: 'band' },
      { t: 0.212, ink: 'band' },
      { t: 0.226, ink: 'canvas' },
      { t: 0.4, ink: 'canvas' },
      { t: 0.412, ink: 'band' },
      { t: 0.428, ink: 'canvas' },
      { t: 0.84, ink: 'canvas' },
      { t: 0.855, ink: 'canvasDeep' },
      { t: 0.875, ink: 'canvas' },
      { t: 0.9, ink: 'canvasShade' },
    ],
    trim: 'teeth',
    trimTops: [0.162],
    window: 'round',
    door: 'plain',
    doorHalf: 0.19,
    doorPost: { radius: 0.005, top: 0.42 },
    patch: true,
  },
}

/** 帐篷在高度 `t` 处的半径：底部微微外撇，不是一根直线锥（门洞也按这条剖面贴） */
export function tentRadius(shape: TentShape, t: number): number {
  return shape.radius * (1 - t) * (1 + 0.05 * (1 - t) ** 2)
}

/** 锥形帐篷的一段顶点：`t` 从裙边 0 到烟口 1 */
export function tentVertex(shape: TentShape, t: number, index: number): Vec3 {
  const angle = (index / shape.sides) * TAU
  let radius = tentRadius(shape, t)
  // 裙边稍微再撑开一点，帆布落地时是摊开的
  if (t === 0) radius = tentRadius(shape, 0) * 1.03 * (1 + wobble(index % shape.sides, 7) * 0.02)
  return [
    shape.x + Math.cos(angle) * radius,
    BASE_Y + t * shape.height,
    shape.z + Math.sin(angle) * radius,
  ]
}

/** 帆布上的一点：`t` 是高度、`out` 是往面外浮多少 */
export function tentPoint(shape: TentShape, angle: number, t: number, out: number): Vec3 {
  const radius = tentRadius(shape, t) + out
  return [
    shape.x + Math.cos(angle) * radius,
    BASE_Y + t * shape.height,
    shape.z + Math.sin(angle) * radius,
  ]
}

/**
 * 吃风的两段顶点（索引区间）：
 * - `canvas` 帆布面（含裙边）—— 整顶帐篷布在风里轻摇，柔度 0.5；
 * - `roll` 门帘卷 —— 横挂着、只两端系着绳，柔度 1，摆得最开。
 * 骨架杆、地钉、徽记都钉死。交给调用方去填 `flagFlex`
 * —— 只有整份几何的组局者才知道顶点总数。
 */
export interface TentSway {
  /** 帆布面的两段：锥面 + 裙边之前的那一截，以及缝在上面的徽记 / 短竖纹 / 补丁 */
  readonly canvas: readonly { readonly start: number; readonly end: number }[]
  readonly roll: { readonly start: number; readonly end: number }
  /** 门洞的半宽（弧度）：门洞暖光按它贴上去，档位各不一样 */
  readonly doorHalf: number
  /** 这一档有没有窗（有窗的那两顶，夜里窗里也透光） */
  readonly window?: 'square' | 'round'
}
