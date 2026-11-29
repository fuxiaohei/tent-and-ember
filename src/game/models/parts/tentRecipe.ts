/**
 * 帐篷的配方与剖面：帆布配色、形状与档位、八档做工表，以及锥面取点与吃风区间。
 */
import { Color } from 'three/webgpu'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { TAU, wobble, type Vec3 } from '@src/game/models/kit/geometry'

export const C = PALETTE

/**
 * 帆布条：帐篷的锥面是一长条一长条布缝起来的 —— 十二个面在奶白 / 米白 / 浅沙 /
 * 淡赭之间轮换，近看是拼布，远看还是一顶奶白的帐篷。
 * 只给大片帆布上色，腰带、裙边与骨架保持原色。
 */
const CLOTH_ROSE = new Color('#dda083')
const CLOTH_BLUE = new Color('#aec6c8')
export const CLOTH_STRIPS: readonly Color[] = [
  C.canvas,
  CLOTH_ROSE,
  C.canvasShade,
  C.trim,
  CLOTH_BLUE,
  C.canvas,
  C.canvasShade,
  CLOTH_ROSE,
  C.trim,
  C.canvasShade,
  CLOTH_BLUE,
  C.canvas,
]

/**
 * 工作帐篷的拼布：只在帆布本色（奶白 / 米白 / 浅沙）之间轮换，没有彩条 ——
 * 工作帐篷不讲穿戴，颜色越少越像它。
 */
const WORK_STRIPS: readonly Color[] = [
  C.canvas,
  C.canvasShade,
  C.trim,
  C.canvas,
  C.canvasShade,
  C.trim,
  C.canvas,
  C.canvasShade,
  C.trim,
  C.canvas,
  C.canvasShade,
  C.trim,
]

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
}

/** 门朝哪儿（弧度）：支杆拉绳也让开这一面 */
export function tentDoorAngle(shape: TentShape): number {
  return Math.PI / 2 + (shape.yaw ?? 0)
}

/** 帐篷的档位：住人三档（精致 / 家常 / 小帐），干活五档 */
export type TentVariant = 'living' | 'home' | 'mini' | 'work1' | 'work2' | 'work3' | 'work4' | 'work5'

/**
 * 一顶帐篷的做工：剖面、花边 / 纹饰、门、窗 —— 八档各一行数据，画法共用一份。
 * 加一档新帐篷只往 `TENT_RECIPES` 里添一行，`pushTent` 不用改。
 */
interface TentRecipe {
  /** 剖面：从裙边到烟口的每一圈（t 与颜色） */
  readonly rings: readonly { readonly t: number; readonly color: Color }[]
  /** 绣上去的浅色花边：一排三角齿从 t0 升到 t1（住人的两档才有，越讲究铺得越多） */
  readonly valance?: readonly { readonly t0: number; readonly t1: number }[]
  /** 腰带下沿的纹饰：短竖纹 / 剪齿 / 麻绳箍（干活的五档） */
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
  /** 门旁一枚赤陶圆牌：只有最精致的那顶有 */
  readonly emblem?: boolean
  /** 帆布上缝着的补丁（火星烫的洞）：干活的五顶都有 */
  readonly patch?: boolean
  /** 拼布的配色（缺省 = 彩拼布）：工作帐篷只用帆布本色 */
  readonly cloth?: readonly Color[]
}

/**
 * 精致档的剖面：垂下的裙边 → 下腰带 → 帆布 → 中腰带 → 帆布 → 上细腰带 → 帆布 → 收口。
 * 三道腰带把一大片帆布断开，远看也有层次。
 */
const LIVING_RINGS: readonly { readonly t: number; readonly color: Color }[] = [
  { t: 0, color: C.canvasShade },
  { t: 0.052, color: C.canvasShade },
  { t: 0.06, color: C.band },
  { t: 0.068, color: C.canvasShade },
  { t: 0.105, color: C.canvas },
  { t: 0.33, color: C.canvas },
  { t: 0.375, color: C.band },
  { t: 0.415, color: C.canvas },
  { t: 0.65, color: C.canvas },
  { t: 0.685, color: C.band },
  { t: 0.72, color: C.canvas },
  { t: 0.9, color: C.canvasShade },
]

/**
 * 八档帐篷的做工表：剖面 / 花边 / 纹饰 / 门 / 窗各写一行数据，画法全共用。
 *
 * 腰带位置是「剖面」（`rings`），花边与纹饰挂在腰带边上，门洞宽窄写在 `doorHalf`。
 * 住人两档带浅色花边（`valance`，绣上去的齿），干活五档是顺着腰带剪的纹饰（`trim`）——
 * 一眼就能分出「这是住的」还是「这是干活的」。精致档再多一枚赤陶圆牌（`emblem`）。
 */
export const TENT_RECIPES: Record<TentVariant, TentRecipe> = {
  /** 精致档：三道腰带 + 两道花边 + 两根齐门高的门框杆 + 门旁一枚赤陶圆牌 —— 基础营地那顶 */
  living: {
    rings: LIVING_RINGS,
    valance: [
      { t0: 0.105, t1: 0.33 },
      { t0: 0.685, t1: 0.72 },
    ],
    door: 'frame',
    doorHalf: 0.15,
    doorPost: { radius: 0.006, top: 0.46 },
    emblem: true,
  },
  /** 家常档：两道腰带 + 一道花边 + 两根门框杆，没有徽记也没有补丁 —— 居住帐篷那顶 */
  home: {
    rings: [
      { t: 0, color: C.canvasShade },
      { t: 0.05, color: C.canvasShade },
      { t: 0.06, color: C.canvas },
      { t: 0.35, color: C.canvas },
      { t: 0.382, color: C.band },
      { t: 0.415, color: C.canvas },
      { t: 0.66, color: C.canvas },
      { t: 0.692, color: C.band },
      { t: 0.725, color: C.canvas },
      { t: 0.9, color: C.canvasShade },
    ],
    valance: [{ t0: 0.415, t1: 0.585 }],
    door: 'frame',
    doorHalf: 0.17,
    doorPost: { radius: 0.0055, top: 0.44 },
  },
  /** 小帐档：一道细腰带 + 一道花边 + 宽门洞（没有门框杆）—— 住人这一族里最小的那顶 */
  mini: {
    rings: [
      { t: 0, color: C.canvasShade },
      { t: 0.06, color: C.canvas },
      { t: 0.36, color: C.canvas },
      { t: 0.39, color: C.band },
      { t: 0.42, color: C.canvas },
      { t: 0.78, color: C.canvas },
      { t: 0.9, color: C.canvasShade },
    ],
    valance: [{ t0: 0.42, t1: 0.62 }],
    door: 'plain',
    doorHalf: 0.21,
    doorPost: { radius: 0.005, top: 0.4 },
  },
  /** work1：一道麻绳色宽腰带、腰下一圈短竖纹、光门洞、拼布只用本色 —— 最素的那顶 */
  work1: {
    cloth: WORK_STRIPS,
    rings: [
      { t: 0, color: C.canvasShade },
      { t: 0.09, color: C.canvas },
      { t: 0.4, color: C.canvas },
      { t: 0.43, color: C.rope },
      { t: 0.46, color: C.canvas },
      { t: 0.6, color: C.canvas },
      { t: 0.612, color: C.canvasShade },
      { t: 0.625, color: C.canvas },
      { t: 0.78, color: C.canvas },
      { t: 0.805, color: C.canvasDeep },
      { t: 0.85, color: C.canvas },
      { t: 0.9, color: C.canvasShade },
    ],
    trim: 'strokes',
    trimTops: [0.43],
    door: 'plain',
    doorHalf: 0.19,
    doorPost: { radius: 0.005, top: 0.42 },
    patch: true,
  },
  /** work2：两道细腰带、下腰带剪一排齿、门上一根门轴杆 —— 做工细一点的那顶 */
  work2: {
    rings: [
      { t: 0, color: C.canvasShade },
      { t: 0.09, color: C.canvas },
      { t: 0.335, color: C.canvas },
      { t: 0.345, color: C.band },
      { t: 0.365, color: C.canvas },
      { t: 0.5, color: C.canvas },
      { t: 0.51, color: C.band },
      { t: 0.53, color: C.canvas },
      { t: 0.78, color: C.canvas },
      { t: 0.805, color: C.canvasDeep },
      { t: 0.85, color: C.canvas },
      { t: 0.9, color: C.canvasShade },
    ],
    trim: 'teeth',
    trimTops: [0.345],
    window: 'square',
    door: 'hinge',
    doorHalf: 0.16,
    doorPost: { radius: 0.005, top: 0.42 },
    patch: true,
  },
  /** work3：腰带下到裙边、顶上再加一道赤陶收口，腰下一圈麻绳箍，门是两根短门框 */
  work3: {
    rings: [
      { t: 0, color: C.canvasShade },
      { t: 0.07, color: C.canvas },
      { t: 0.078, color: C.band },
      { t: 0.1, color: C.canvas },
      { t: 0.5, color: C.canvas },
      { t: 0.512, color: C.canvasShade },
      { t: 0.525, color: C.canvas },
      { t: 0.8, color: C.canvas },
      { t: 0.86, color: C.band },
      { t: 0.872, color: C.canvasShade },
      { t: 0.9, color: C.canvasShade },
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
      { t: 0, color: C.canvasShade },
      { t: 0.09, color: C.canvas },
      { t: 0.13, color: C.canvas },
      { t: 0.14, color: C.band },
      { t: 0.165, color: C.canvas },
      { t: 0.56, color: C.canvas },
      { t: 0.58, color: C.band },
      { t: 0.66, color: C.canvas },
      { t: 0.78, color: C.canvas },
      { t: 0.805, color: C.canvasDeep },
      { t: 0.85, color: C.canvas },
      { t: 0.9, color: C.canvasShade },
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
      { t: 0, color: C.canvasShade },
      { t: 0.06, color: C.canvas },
      { t: 0.15, color: C.canvas },
      { t: 0.162, color: C.band },
      { t: 0.212, color: C.band },
      { t: 0.226, color: C.canvas },
      { t: 0.4, color: C.canvas },
      { t: 0.412, color: C.band },
      { t: 0.428, color: C.canvas },
      { t: 0.84, color: C.canvas },
      { t: 0.855, color: C.canvasDeep },
      { t: 0.875, color: C.canvas },
      { t: 0.9, color: C.canvasShade },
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
