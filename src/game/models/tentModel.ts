/**
 * 帐篷件：营地用的那处帆布主体。
 *
 * 七档帐篷画在同一处 —— 同一套做法：多面锥、帆布竖缝、双层垂裙、削细的支杆与拉绳、
 * 烟口领、同一份调色板。住人三档、干活四档，各差一点：
 *
 * | | 精致 `living` | 家常 `home` | 小帐 `mini` | `work1` | `work2` | `work3` | `work4` |
 * | --- | --- | --- | --- | --- | --- | --- | --- |
 * | 腰带 | 三道赤陶腰 | 两道赤陶腰 | 一道赤陶腰 | 一道**麻绳色**宽腰带 | 两道**细**腰带 | 移到裙边 + 顶上一道收口 | **宽腰带提到肩下** + 裙边一道细腰 |
 * | 纹饰 | 两道花边 | 一道花边 | 一道花边 | 腰下一圈短竖纹 | 腰带下沿剪一排齿（朝下） | **两道**麻绳箍 | 高腰带下一圈短竖纹 |
 * | 门 | 窄门洞 + 两根门框杆 | 窄门洞 + 两根细门框杆 | 宽门洞，光口 | 宽门洞，光口 | 窄门洞 + 一根门轴杆 | 最宽门洞 + 两根短门框 | 窄门洞 + 一根门轴杆 |
 * | 窗 | 无（门旁一枚赤陶圆牌） | 无 | 无 | **无** | **方窗**：浅色窗布 + 深木格 | **圆窗**：木圈 + 深色洞 + 麻绳十字 | **无** |
 * | 其它 | — | — | — | 补丁 | 补丁 | 补丁 | 补丁 |
 *
 * 差别写在 `TENT_RECIPES` 里（剖面 / 花边 / 纹饰 / 门 / 窗 / 徽记 / 补丁），不是几份画法 ——
 * 加一顶新的帐篷只需在表里多一行，公共画法一行不改。这样它们看上去才像一家人，
 * 又各自认得出是谁家的。
 */
import { Color } from 'three/webgpu'
import { quadSide, tri } from '@src/game/models/kit/light'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushDisc,
  pushPebble,
  pushPlaneDisc,
} from '@src/game/models/kit/primitives'
import {
  TAU,
  cross,
  normalize,
  wobble,
  type SwayRange,
  type Vec3,
} from '@src/game/models/kit/geometry'

const C = PALETTE

/**
 * 帆布条：帐篷的锥面是一长条一长条布缝起来的 —— 十二个面在奶白 / 米白 / 浅沙 /
 * 淡赭之间轮换，近看是拼布，远看还是一顶奶白的帐篷。
 * 只给大片帆布上色，腰带、裙边与骨架保持原色。
 */
const CLOTH_ROSE = new Color('#dda083')
const CLOTH_BLUE = new Color('#aec6c8')
const CLOTH_STRIPS: readonly Color[] = [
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

/** 帐篷的档位：住人三档（精致 / 家常 / 小帐），干活四档 */
export type TentVariant = 'living' | 'home' | 'mini' | 'work1' | 'work2' | 'work3' | 'work4'

/**
 * 一顶帐篷的做工：剖面、花边 / 纹饰、门、窗 —— 六档各一行数据，画法共用一份。
 * 加一档新帐篷只往 `TENT_RECIPES` 里添一行，`pushTent` 不用改。
 */
interface TentRecipe {
  /** 剖面：从裙边到烟口的每一圈（t 与颜色） */
  readonly rings: readonly { readonly t: number; readonly color: Color }[]
  /** 绣上去的浅色花边：一排三角齿从 t0 升到 t1（住人的两档才有，越讲究铺得越多） */
  readonly valance?: readonly { readonly t0: number; readonly t1: number }[]
  /** 腰带下沿的纹饰：短竖纹 / 剪齿 / 麻绳箍（干活的四档） */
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
  /** 帆布上缝着的补丁（火星烫的洞）：干活的四顶都有 */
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
 * 六档帐篷的做工表：剖面 / 花边 / 纹饰 / 门 / 窗各写一行数据，画法全共用。
 *
 * 腰带位置是「剖面」（`rings`），花边与纹饰挂在腰带边上，门洞宽窄写在 `doorHalf`。
 * 住人两档带浅色花边（`valance`，绣上去的齿），干活四档是顺着腰带剪的纹饰（`trim`）——
 * 一眼就能分出「这是住的」还是「这是干活的」。精致档再多一枚赤陶圆牌（`emblem`）。
 */
const TENT_RECIPES: Record<TentVariant, TentRecipe> = {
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
  /** work4：宽腰带提得最高（在肩下）、腰下一圈短竖纹，裙边上一道细腰，门上一根门轴杆 —— 种植园那顶 */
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
}

/** 帆布竖缝的分段高度：从裙边到烟口，一段一段压上去 */
const SEAM_RINGS = [0.03, 0.22, 0.42, 0.62, 0.8, 0.92] as const

/**
 * 裙边：帆布落地时堆出来的一圈褶 —— 底沿一高一低，贴地还折回来薄薄一层。
 * 建成态的整幅布、建造态的半幅布都落在同一圈地上，所以这条褶只画这一处；
 * 裙边压在地上，不吃风。
 */
function pushTentSkirt(positions: number[], colors: number[], shape: TentShape): void {
  const sides = shape.sides
  const baseRadius = tentRadius(shape, 0)
  const outer = (angle: number, scale: number, y: number): Vec3 => [
    shape.x + Math.cos(angle) * baseRadius * scale,
    y,
    shape.z + Math.sin(angle) * baseRadius * scale,
  ]
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const nextAngle = ((index + 1) / sides) * TAU
    const low = BASE_Y - 0.014
    const high = BASE_Y - 0.004
    quadSide(
      positions,
      colors,
      outer(angle, 1.05, index % 2 === 0 ? low : high),
      outer(nextAngle, 1.05, index % 2 === 0 ? high : low),
      outer(nextAngle, 1.005, BASE_Y + 0.01),
      outer(angle, 1.005, BASE_Y + 0.01),
      C.canvasShade,
      0.96,
      [Math.cos(angle), 0.2, Math.sin(angle)],
    )
    // 压在地上的第二道褶：布不是一片片摊平，落地那一截还折回来薄薄一层
    quadSide(
      positions,
      colors,
      outer(angle, 1.06, index % 2 === 0 ? BASE_Y - 0.017 : BASE_Y - 0.012),
      outer(nextAngle, 1.06, index % 2 === 0 ? BASE_Y - 0.012 : BASE_Y - 0.017),
      outer(nextAngle, 1.05, index % 2 === 0 ? low : high),
      outer(angle, 1.05, index % 2 === 0 ? high : low),
      C.canvasDeep,
      0.94,
      [Math.cos(angle), 0.12, Math.sin(angle)],
    )
  }
}

/**
 * 帆布的竖缝：相邻两个面之间的一道道压条 —— 布是一幅幅缝起来的，不是一张无缝的锥。
 * 只往面外浮 4 毫米，远看是一道道竖棱，近看才认得出是压条；
 * 它是布自己的结构，不是贴上去的装饰，所以跟着帆布一起吃风。
 */
function pushCanvasSeams(
  positions: number[],
  colors: number[],
  shape: TentShape,
  rings: readonly number[],
): void {
  const sides = shape.sides
  const half = (TAU / sides) * 0.075
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const hint: Vec3 = [Math.cos(angle), 0.28, Math.sin(angle)]
    const at = (a: number, t: number): Vec3 => {
      const radius = tentRadius(shape, t) + 0.004
      return [
        shape.x + Math.cos(a) * radius,
        BASE_Y + t * shape.height,
        shape.z + Math.sin(a) * radius,
      ]
    }
    for (let level = 0; level < rings.length - 1; level++) {
      const t0 = rings[level]!
      const t1 = rings[level + 1]!
      quadSide(
        positions,
        colors,
        at(angle - half, t0),
        at(angle + half, t0),
        at(angle + half, t1),
        at(angle - half, t1),
        C.canvasDeep,
        0.94,
        hint,
      )
    }
  }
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

/** 骨架的三圈环杆高度（帐篷高度 t 处） */
const HOOPS = [0.2, 0.45, 0.7] as const
/** 帆布蒙到一半：环的比例（裙边 → 帆布 → 翻边） */
const CANVAS_RINGS = [0, 0.08, 0.26, 0.45] as const

/**
 * 帐篷的骨架：方木地基 + 中心杆 + 顶端横担 + 三圈环杆 + 六根斜支杆。
 * 布还没蒙满，杆与杆之间的空隙就是"还在建"的读法。
 */
export function pushTentFrame(positions: number[], colors: number[], shape: TentShape): void {
  const sides = shape.sides

  // 方木地基：一圈矮梁把帆布的落地圈固定住 —— 先打地基，再立杆
  const groundRadius = tentRadius(shape, 0) * 1.03
  for (let index = 0; index < sides; index++) {
    const a0 = (index / sides) * TAU
    const a1 = ((index + 1) / sides) * TAU
    // 每段留一点缝：是一根根拼上去的，不是一圈切出来的
    const from: Vec3 = [
      shape.x + Math.cos(a0) * groundRadius,
      BASE_Y * 0.6,
      shape.z + Math.sin(a0) * groundRadius,
    ]
    const to: Vec3 = [
      shape.x + Math.cos(a0 + (a1 - a0) * 0.88) * groundRadius,
      BASE_Y + 0.03,
      shape.z + Math.sin(a0 + (a1 - a0) * 0.88) * groundRadius,
    ]
    pushBeam(positions, colors, from, to, 0.017, index % 2 === 0 ? C.wood : C.woodLight, 8)
  }

  // 中心杆：从地基直立到顶，帆布最后就绷在它上面
  pushBeam(
    positions,
    colors,
    [shape.x, BASE_Y * 0.6, shape.z],
    [shape.x, BASE_Y + shape.height * 0.98, shape.z],
    0.021,
    C.woodDark,
    8,
    C.woodLight,
  )

  // 顶端横担：等旗（这里是帐篷的顶环）挂上去的横木，两头各一枚小榫头
  const topY = BASE_Y + shape.height * 0.9
  pushBeam(
    positions,
    colors,
    [shape.x - 0.09, topY, shape.z],
    [shape.x + 0.09, topY, shape.z],
    0.013,
    C.wood,
    6,
    C.endGrain,
  )
  for (const side of [-1, 1]) {
    pushCone(
      positions,
      colors,
      shape.x + side * 0.09,
      shape.z,
      0.017,
      topY - 0.01,
      0.03,
      4,
      C.woodLight,
    )
  }

  // 三圈环杆：每圈按面数拼短杆，端头略微探出、错开半格 —— 手工搭出来的骨架
  for (let level = 0; level < HOOPS.length; level++) {
    const t = HOOPS[level]!
    const radius = tentRadius(shape, t)
    const y = BASE_Y + t * shape.height
    for (let index = 0; index < sides; index++) {
      const a0 = (index / sides) * TAU + level * 0.1
      const a1 = ((index + 1) / sides) * TAU + level * 0.1
      const r0 = radius * (1 + (wobble(index, 31) - 0.5) * 0.02)
      const r1 = radius * (1 + (wobble(index + 1, 31) - 0.5) * 0.02)
      pushBeam(
        positions,
        colors,
        [shape.x + Math.cos(a0) * r0, y, shape.z + Math.sin(a0) * r0],
        [shape.x + Math.cos(a1) * r1, y, shape.z + Math.sin(a1) * r1],
        0.009,
        index % 2 === 0 ? C.wood : C.woodLight,
        8,
      )
    }
  }

  // 六根斜支杆：从地面斜上、在杆顶附近交叉，再往外探出一截；每根拉一条绳到地钉
  const crossPoint: Vec3 = [shape.x + shape.radius * 0.02, BASE_Y + shape.height * 0.92, shape.z]
  for (let pole = 0; pole < shape.poles; pole++) {
    const angle = (pole / shape.poles) * TAU + 0.3
    const foot: Vec3 = [
      shape.x + Math.cos(angle) * shape.radius * 0.9,
      BASE_Y,
      shape.z + Math.sin(angle) * shape.radius * 0.9,
    ]
    const reach = 1.05 + wobble(pole, 11) * 0.1
    const tip: Vec3 = [
      foot[0] + (crossPoint[0] - foot[0]) * reach,
      foot[1] + (crossPoint[1] - foot[1]) * reach,
      foot[2] + (crossPoint[2] - foot[2]) * reach,
    ]
    pushBeam(positions, colors, foot, tip, 0.011, C.woodDark, 8, C.woodLight)

    // 只给背面的支杆拉绳：正面的绳会横在门口前面
    const pegAngle = angle + 0.3
    if (Math.cos(pegAngle - tentDoorAngle(shape)) > 0.2) continue
    const peg: Vec3 = [
      shape.x + Math.cos(pegAngle) * shape.radius * 1.26,
      BASE_Y,
      shape.z + Math.sin(pegAngle) * shape.radius * 1.26,
    ]
    pushBeam(positions, colors, tip, [peg[0], peg[1] + 0.04, peg[2]], 0.003, C.wood, 6)
    pushBeam(positions, colors, peg, [peg[0], peg[1] + 0.075, peg[2]], 0.011, C.woodDark, 6)
  }
}

/** 帐篷的帆布：只蒙了下半幅，上沿是一道翻出来的布边（还没绷紧） */
export function pushTentCanvas(positions: number[], colors: number[], shape: TentShape): void {
  const sides = shape.sides

  // 蒙布：沿着骨架的锥面铺下来，每一面明暗差一点点
  for (let level = 0; level < CANVAS_RINGS.length - 1; level++) {
    const t = CANVAS_RINGS[level]!
    const next = CANVAS_RINGS[level + 1]!
    for (let index = 0; index < sides; index++) {
      const angle = ((index + 0.5) / sides) * TAU
      const hint: Vec3 = [Math.cos(angle), 0.35, Math.sin(angle)]
      const v0 = tentVertex(shape, t, index)
      const v1 = tentVertex(shape, t, index + 1)
      const u0 = tentVertex(shape, next, index)
      const u1 = tentVertex(shape, next, index + 1)
      quadSide(
        positions,
        colors,
        v0,
        v1,
        u1,
        u0,
        level === 0 ? C.canvasShade : C.canvas,
        index % 2 === 0 ? 1 : 0.985,
        hint,
      )
    }
  }

  // 帆布竖缝：蒙上去的这半幅布也是缝起来的
  pushCanvasSeams(positions, colors, shape, SEAM_RINGS.filter((t) => t < CANVAS_RINGS[CANVAS_RINGS.length - 1]!))

  // 裙边：帆布落地时堆出来的一圈褶（两态共用，画法在 `pushTentSkirt`）
  pushTentSkirt(positions, colors, shape)

  // 翻边：蒙布的上沿折过最高的那圈环杆，布边看得见厚度 —— 还没绷紧的那一段
  const t = CANVAS_RINGS[CANVAS_RINGS.length - 1]!
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const nextAngle = ((index + 1) / sides) * TAU
    const at = (a: number, scale: number, y: number): Vec3 => [
      shape.x + Math.cos(a) * tentRadius(shape, t) * scale,
      y,
      shape.z + Math.sin(a) * tentRadius(shape, t) * scale,
    ]
    const y = BASE_Y + t * shape.height
    quadSide(
      positions,
      colors,
      at(angle, 1, y),
      at(nextAngle, 1, y),
      at(nextAngle, 1.12, y + 0.018),
      at(angle, 1.12, y + 0.018),
      C.canvasDeep,
      1,
      [Math.cos(angle), 0.3, Math.sin(angle)],
    )
  }
}

/**
 * 还没铺开的那幅布：卷成一捆搁在帐篷脚边（靠外一圈，看得见），
 * 两头用石头压住、中间捆一道绳。
 * 它是帐篷自己的布，不是工地上的杂物 —— 所以不另立一件主体。
 */
export function pushCanvasRoll(
  positions: number[],
  colors: number[],
  shape: TentShape,
  angle: number,
): void {
  const distance = tentRadius(shape, 0) * 1.05 + 0.12
  const center: Vec3 = [
    shape.x + Math.cos(angle) * distance,
    BASE_Y + 0.05,
    shape.z + Math.sin(angle) * distance,
  ]
  const sides = 8
  const segments = 6
  const half = 0.17
  // 卷布横搁在地上（沿切线方向），一头高一头低
  const at = (segment: number, index: number): Vec3 => {
    const along = -half + (segment / segments) * half * 2
    const wob = 1 + (wobble(index % sides + segment * 5, 43) - 0.5) * 0.06
    const r = 0.048 * wob
    const ring = (index / sides) * TAU
    return [
      center[0] + Math.cos(angle + Math.PI / 2) * along,
      center[1] + Math.sin(ring) * r + along * 0.04,
      center[2] + Math.sin(angle + Math.PI / 2) * along + Math.cos(ring) * r,
    ]
  }
  for (let segment = 0; segment < segments; segment++) {
    for (let index = 0; index < sides; index++) {
      const ring = ((index + 0.5) / sides) * TAU
      const hint: Vec3 = [Math.cos(ring), 0.5, Math.sin(ring)]
      quadSide(
        positions,
        colors,
        at(segment, index),
        at(segment, index + 1),
        at(segment + 1, index + 1),
        at(segment + 1, index),
        index % 2 === 0 ? C.canvas : C.canvasShade,
        1,
        hint,
      )
    }
  }
  // 捆在卷布上的两道绳
  for (const t of [-0.45, 0.45]) {
    const along = t * half * 2
    pushBeam(
      positions,
      colors,
      [
        center[0] + Math.cos(angle + Math.PI / 2) * along,
        center[1] + 0.052,
        center[2] + Math.sin(angle + Math.PI / 2) * along,
      ],
      [
        center[0] + Math.cos(angle + Math.PI / 2) * along - Math.cos(angle) * 0.06,
        center[1] - 0.03,
        center[2] + Math.sin(angle + Math.PI / 2) * along - Math.sin(angle) * 0.06,
      ],
      0.005,
      C.rope,
      4,
    )
  }
  // 压住布卷两头的石头：布不会自己躺住
  for (const side of [-1, 1]) {
    const along = side * (half + 0.03)
    pushPebble(
      positions,
      colors,
      center[0] + Math.cos(angle + Math.PI / 2) * along,
      center[2] + Math.sin(angle + Math.PI / 2) * along,
      0.04,
      0.036,
      C.stone,
      BASE_Y * 0.6,
    )
  }
}

/**
 * 帐篷本体：帆布锥 + 一圈垂下的裙边 + 烟口领 + 门口的帘 + 六根支杆（带拉绳与地钉）。
 * 门朝 +z。
 */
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

/**
 * 帆布面的柔度：底部压在地上、顶部被中心杆撑着，两头都钉死，**中段**才鼓得起来。
 * 归一化高度过一个正弦鼓包 —— 布面在风里一起一伏，不会整体平移着从腰带里穿出去。
 */
export function tentCanvasFlex(height: number): (y: number) => number {
  return (y) => {
    const t = (y - BASE_Y) / height
    if (t <= 0 || t >= 1) return 0
    return Math.sin(Math.PI * t) * 0.4
  }
}

/**
 * 建成态本体要交给 `buildingGeometryOf` 的那几段吃风区间：
 * 帆布按高度给柔度、门帘卷是自由端（多摆几倍）。
 *
 * 五座建筑的 `body` 都是这三行 —— 所以只写这一处。
 * 水上的帐篷整顶抬高了 `lift`，柔度得按抬高**之前**的高度算，所以先减回去。
 */
export function tentSwayRanges(
  sway: TentSway,
  shape: TentShape,
  lift = 0,
): SwayRange[] {
  const flex = tentCanvasFlex(shape.height)
  return [
    ...sway.canvas.map((range) => ({ ...range, flex: (y: number) => flex(y - lift) })),
    { ...sway.roll, flex: 1.6 },
  ]
}

export function pushTent(
  positions: number[],
  colors: number[],
  shape: TentShape,
  variant: TentVariant,
): TentSway {
  const recipe = TENT_RECIPES[variant]
  const rings = recipe.rings
  const cloth = recipe.cloth ?? CLOTH_STRIPS
  const sides = shape.sides
  const canvasStart = positions.length / 3

  for (let level = 0; level < rings.length - 1; level++) {
    const ring = rings[level]!
    const next = rings[level + 1]!
    for (let index = 0; index < sides; index++) {
      const angle = ((index + 0.5) / sides) * TAU
      const hint: Vec3 = [Math.cos(angle), 0.35, Math.sin(angle)]
      const v0 = tentVertex(shape, ring.t, index)
      const v1 = tentVertex(shape, ring.t, index + 1)
      const u0 = tentVertex(shape, next.t, index)
      const u1 = tentVertex(shape, next.t, index + 1)
      // 每一面是一条布：颜色按条轮换，明暗再差一点点，读得出帆布的棱
      const strip = ring.color === C.canvas ? cloth[index % cloth.length]! : ring.color
      quadSide(positions, colors, v0, v1, u1, u0, strip, index % 2 === 0 ? 1 : 0.985, hint)
    }
  }

  // 花边：腰带边上立起一排浅色小三角 —— 「带装饰的帐篷」最显眼的那几道花边
  for (const band of recipe.valance ?? []) pushValance(positions, colors, shape, band.t0, band.t1)

  // 帆布竖缝：相邻两个面之间的一道道压条（布是缝起来的，不是一张无缝的锥）
  pushCanvasSeams(positions, colors, shape, SEAM_RINGS)

  // 帆布面到裙边为止：裙边压在地上，钉死不动
  const canvasFaces = { start: canvasStart, end: positions.length / 3 }

  // 裙边：帆布落地时堆出来的一圈褶（两态共用，画法在 `pushTentSkirt`）
  pushTentSkirt(positions, colors, shape)

  // 烟口：一圈往里收的帆布领 + 内侧压一块深色，读出「开口」
  const top = rings[rings.length - 1]!
  const holeRadius = tentRadius(shape, top.t)
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const nextAngle = ((index + 1) / sides) * TAU
    const low = (a: number): Vec3 => [
      shape.x + Math.cos(a) * holeRadius,
      BASE_Y + top.t * shape.height,
      shape.z + Math.sin(a) * holeRadius,
    ]
    const high = (a: number): Vec3 => [
      shape.x + Math.cos(a) * holeRadius * 0.86,
      BASE_Y + top.t * shape.height + 0.022,
      shape.z + Math.sin(a) * holeRadius * 0.86,
    ]
    quadSide(positions, colors, low(angle), low(nextAngle), high(nextAngle), high(angle), C.canvasDeep, 1, [
      Math.cos(angle),
      0.3,
      Math.sin(angle),
    ])
  }
  pushDisc(
    positions,
    colors,
    shape.x,
    shape.z,
    holeRadius * 0.84,
    sides,
    BASE_Y + top.t * shape.height - 0.004,
    C.door,
  )

  // 门口：深色的洞 + 顶上卷起来的帘
  const doorAngle = tentDoorAngle(shape)
  const surface = (offset: number, t: number, out: number): Vec3 => {
    const angle = doorAngle + offset
    // 门整片浮在帆布外侧一点：帆布每个环之间是直线，门是平的四边形，
    // 贴太近会被帆布吃掉（z-fighting），留 0.008 的余量就够
    const radius = tentRadius(shape, t) * (t <= 0 ? 1.03 : 1) + out
    return [
      shape.x + Math.cos(angle) * radius,
      BASE_Y + t * shape.height,
      shape.z + Math.sin(angle) * radius,
    ]
  }
  const lift = 0.006
  // 门洞：下宽上窄的深色梯形，落到地上，帆布裙边压着门脚
  const doorBase = 0
  const half = recipe.doorHalf
  const leftBottom = surface(-half, doorBase, lift * 1.6)
  const rightBottom = surface(half, doorBase, lift * 1.6)
  tri(
    positions,
    colors,
    leftBottom,
    rightBottom,
    surface(half * 0.87, 0.4, lift * 1.6),
    C.door,
    1,
    [0, 0.2, 1],
  )
  tri(
    positions,
    colors,
    leftBottom,
    surface(half * 0.87, 0.4, lift * 1.6),
    surface(-half * 0.87, 0.4, lift * 1.6),
    C.door,
    1,
    [0, 0.2, 1],
  )

  // 门框杆：住人的两档两根齐门高，干活的四档各差一档 —— 光口 / 一根门轴 / 两根短框
  const doorPost = (side: number): void => {
    pushBeam(
      positions,
      colors,
      surface(side * (half + 0.02), doorBase, lift * 1.4),
      surface(side * (half + 0.005), recipe.doorPost.top, lift * 1.4),
      recipe.doorPost.radius,
      C.woodDark,
      6,
    )
  }
  if (recipe.door === 'frame') {
    for (const side of [1, -1]) doorPost(side)
  } else if (recipe.door === 'hinge') {
    doorPost(-1)
  }

  // 门帘卷起来横在门顶，用两道绳子系住 —— 比两片乱飘的三角布干净得多
  const rollY = 0.425
  const swayStart = positions.length / 3
  pushBeam(
    positions,
    colors,
    surface(-0.28, rollY, 0.004),
    surface(0.28, rollY, 0.004),
    0.011,
    C.canvasDeep,
    6,
    C.canvasShade,
  )
  const swayEnd = positions.length / 3
  for (const side of [-0.15, 0.15]) {
    pushBeam(
      positions,
      colors,
      surface(side, rollY - 0.018, 0.008),
      surface(side, rollY + 0.022, 0.008),
      0.0035,
      C.rope,
      4,
    )
  }

  // 支杆：从地面斜上、在烟口处交叉，再往各自方向探出去一截；每根再拉一条绳到地钉
  const crossPoint: Vec3 = [shape.x + shape.radius * 0.02, BASE_Y + shape.height * 0.92, shape.z]
  for (let pole = 0; pole < shape.poles; pole++) {
    const angle = (pole / shape.poles) * TAU + 0.3
    const foot: Vec3 = [
      shape.x + Math.cos(angle) * shape.radius * 0.9,
      BASE_Y,
      shape.z + Math.sin(angle) * shape.radius * 0.9,
    ]
    const reach = 1.05 + wobble(pole, 11) * 0.1
    const tip: Vec3 = [
      foot[0] + (crossPoint[0] - foot[0]) * reach,
      foot[1] + (crossPoint[1] - foot[1]) * reach,
      foot[2] + (crossPoint[2] - foot[2]) * reach,
    ]
    pushBeam(positions, colors, foot, tip, 0.011, C.woodDark, 8, C.woodLight)

    // 只给背面的支杆拉绳：正面的绳会横在门和挂饰前面，看成一道栏杆
    const pegAngle = angle + 0.3
    if (Math.cos(pegAngle - tentDoorAngle(shape)) > 0.2) continue
    const peg: Vec3 = [
      shape.x + Math.cos(pegAngle) * shape.radius * 1.26,
      BASE_Y,
      shape.z + Math.sin(pegAngle) * shape.radius * 1.26,
    ]
    pushBeam(positions, colors, tip, [peg[0], peg[1] + 0.04, peg[2]], 0.003, C.wood, 6)
    pushBeam(positions, colors, peg, [peg[0], peg[1] + 0.075, peg[2]], 0.011, C.woodDark, 6)
  }

  // 缝在帆布上的东西：跟布面同一套柔度，否则风一吹这些就从腰带上漂走了
  const decorStart = positions.length / 3
  // 干活的四档：顺着腰带剪的纹饰 + 那块补丁（火星烫的洞，干活的记号）
  if (recipe.trim) pushTrim(positions, colors, shape, recipe.trim, recipe.trimTops ?? [])
  if (recipe.patch) pushPatch(positions, colors, shape)
  if (recipe.window) pushWorkWindow(positions, colors, shape, recipe.window)
  // 精致档：门旁一枚赤陶圆牌
  if (recipe.emblem) pushEmblem(positions, colors, shape)
  return {
    canvas: [canvasFaces, { start: decorStart, end: positions.length / 3 }],
    roll: { start: swayStart, end: swayEnd },
    doorHalf: half,
    window: recipe.window,
  }
}

/**
 * 干活帐篷的纹饰：四档各一样，都挂在腰带下沿 ——
 * 短竖纹（最素）、剪出来的齿（指向下，不像住人那顶有浅色描边）、麻绳箍（绕一圈绳）。
 *
 * 位置由 `TENT_RECIPES` 的 `trimTops` 给，所以换一顶帐篷只要在表里添一行。
 */
function pushTrim(
  positions: number[],
  colors: number[],
  shape: TentShape,
  trim: 'strokes' | 'teeth' | 'rope',
  tops: readonly number[],
): void {
  for (const top of tops) {
    if (trim === 'strokes') pushTrimStrokes(positions, colors, shape, top)
    else if (trim === 'teeth') pushTrimTeeth(positions, colors, shape, top)
    else pushTrimRope(positions, colors, shape, top)
  }
}

/**
 * 住人两档的花边：一排浅色小三角从腰带下沿往上立起来 ——
 * 一面两道、位置错开，远看是一条连续的缎带而不是几枚大三角。
 * 它是绣在布上的，所以跟着帆布一起吃风（调用点落在帆布的吃风区间里）。
 */
function pushValance(
  positions: number[],
  colors: number[],
  shape: TentShape,
  t0: number,
  t1: number,
): void {
  const sides = shape.sides
  const out = 0.005
  for (let index = 0; index < sides; index++) {
    const angle = ((index + 0.5) / sides) * TAU
    const hint: Vec3 = [Math.cos(angle), 0.35, Math.sin(angle)]
    const v0 = tentVertex(shape, t0, index)
    const v1 = tentVertex(shape, t0, index + 1)
    const u0 = tentVertex(shape, t1, index)
    const u1 = tentVertex(shape, t1, index + 1)
    const lerp = (p: Vec3, q: Vec3, t: number): Vec3 => [
      p[0] + (q[0] - p[0]) * t + Math.cos(angle) * out,
      p[1] + (q[1] - p[1]) * t,
      p[2] + (q[2] - p[2]) * t + Math.sin(angle) * out,
    ]
    for (const [from, to] of [
      [0.1, 0.5],
      [0.5, 0.9],
    ] as const) {
      tri(
        positions,
        colors,
        lerp(v0, v1, from),
        lerp(v0, v1, to),
        lerp(u0, u1, (from + to) / 2),
        C.trim,
        1,
        hint,
      )
    }
  }
}

/** 帆布上的一点：`t` 是高度、`out` 是往面外浮多少 */
function tentPoint(shape: TentShape, angle: number, t: number, out: number): Vec3 {
  const radius = tentRadius(shape, t) + out
  return [
    shape.x + Math.cos(angle) * radius,
    BASE_Y + t * shape.height,
    shape.z + Math.sin(angle) * radius,
  ]
}

/** work1 的短竖纹：腰带下缘挂一圈短短的竖道子，隔一面一道 */
function pushTrimStrokes(positions: number[], colors: number[], shape: TentShape, top: number): void {
  const sides = shape.sides
  const drop = 0.055
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const next = ((index + 1) / sides) * TAU
    // 只挂一半的面：隔一面一道，稀一点才像粗做的活儿
    if (index % 2 === 1) continue
    // 每一面里的一道竖纹，宽度只占面宽的一半
    const halfSpan = (next - angle) * 0.22
    quadSide(
      positions,
      colors,
      tentPoint(shape, angle + halfSpan * 0.2, top - drop, 0.006),
      tentPoint(shape, angle + halfSpan * 1.8, top - drop, 0.006),
      tentPoint(shape, angle + halfSpan * 1.8, top - 0.004, 0.006),
      tentPoint(shape, angle + halfSpan * 0.2, top - 0.004, 0.006),
      C.canvasDeep,
      1,
      [Math.cos(angle), 0.2, Math.sin(angle)],
    )
  }
}

/**
 * work2 的剪齿：腰带下沿剪成一排齿，**尖朝下**。
 * 跟住人那顶的三角齿是一对反着的形 —— 那顶的齿朝上、有浅色描边（绣上去的花边），
 * 这顶的齿是顺着腰带剪出来的边，所以用深一档的帆布色、不做描边。
 */
function pushTrimTeeth(positions: number[], colors: number[], shape: TentShape, top: number): void {
  const sides = shape.sides
  const drop = 0.05
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const next = ((index + 1) / sides) * TAU
    const hint: Vec3 = [Math.cos(angle), 0.2, Math.sin(angle)]
    tri(
      positions,
      colors,
      tentPoint(shape, angle + (next - angle) * 0.18, top, 0.006),
      tentPoint(shape, next - (next - angle) * 0.18, top, 0.006),
      tentPoint(shape, angle + (next - angle) * 0.5, top - drop, 0.006),
      C.canvasDeep,
      1,
      hint,
    )
  }
}

/**
 * work3 的麻绳箍：一道麻绳绕帐篷一圈，压在帆布上 —— 束住的是布，也是这顶帐篷的做工。
 * 按面数分段的短绳首尾相接，跟围栏的横杆是同一根绳子。
 */
function pushTrimRope(positions: number[], colors: number[], shape: TentShape, top: number): void {
  const sides = shape.sides
  for (let index = 0; index < sides; index++) {
    const angle = (index / sides) * TAU
    const next = ((index + 1) / sides) * TAU
    pushBeam(
      positions,
      colors,
      tentPoint(shape, angle, top, 0.006),
      tentPoint(shape, next, top, 0.006),
      0.0085,
      C.rope,
      6,
    )
  }
}

/** 门洞暖光的颜色：一盏搁在地上的灯透出来的暖黄 */
export const DOOR_GLOW_TINT = new Color('#ffb066')

/** 门洞暖光贴在哪儿：水上的帐篷整顶被抬到平台上，光池也得跟着上平台面 */
export interface DoorGlowPlacement {
  /** 帐篷整顶抬高的量（默认在地上） */
  readonly lift?: number
  /** 门口那片光池画在哪个高度（默认贴在网格线之上） */
  readonly floorY?: number
}

/**
 * 帐篷透出来的光：三片加色的暖色 ——
 * - **门洞里那一片**：下亮上暗，像帐里搁着一盏低处的灯，越往上越暗；
 * - **门口地上的一片光池**：从裙边外沿往外淡出去，是灯洒在门前地上的一小滩；
 * - **窗里那一片**（有窗的两档才有）：从窗心往外淡，木头窗棂 / 麻绳十字压在光前面。
 *
 * 都用加色混合（材质那边管），白天把透明度压到 0。
 * 都不动：门帘在风里晃，灯光不跟着晃。
 */
export function pushTentGlow(
  positions: number[],
  colors: number[],
  shape: TentShape,
  tent: TentSway,
  placement: DoorGlowPlacement = {},
): void {
  const doorHalf = tent.doorHalf
  const lift = placement.lift ?? 0
  const floorY = placement.floorY ?? BASE_Y - 0.008
  const doorAngle = tentDoorAngle(shape)
  const push = (point: Vec3, level: number): void => {
    positions.push(point[0], point[1], point[2])
    colors.push(DOOR_GLOW_TINT.r * level, DOOR_GLOW_TINT.g * level, DOOR_GLOW_TINT.b * level)
  }

  // 门洞里的光：四行，往上越来越暗
  const rows = [
    { t: 0.02, half: doorHalf * 0.86, level: 1 },
    { t: 0.16, half: doorHalf * 0.85, level: 0.86 },
    { t: 0.3, half: doorHalf * 0.82, level: 0.66 },
    { t: 0.4, half: doorHalf * 0.76, level: 0.48 },
  ]
  const onWall = (t: number, offset: number): Vec3 => {
    const angle = doorAngle + offset
    const radius = tentRadius(shape, t) * (t < 0.05 ? 1.03 : 1) + 0.022
    return [
      shape.x + Math.cos(angle) * radius,
      BASE_Y + lift + t * shape.height,
      shape.z + Math.sin(angle) * radius,
    ]
  }
  for (let row = 0; row < rows.length - 1; row++) {
    const lower = rows[row]!
    const upper = rows[row + 1]!
    const bl = onWall(lower.t, -lower.half)
    const br = onWall(lower.t, lower.half)
    const tr = onWall(upper.t, upper.half)
    const tl = onWall(upper.t, -upper.half)
    push(bl, lower.level)
    push(br, lower.level)
    push(tr, upper.level)
    push(bl, lower.level)
    push(tr, upper.level)
    push(tl, upper.level)
  }

  // 门口地上的一片光池：裙边外面那一圈的亮斑，越往外越淡
  const skirt = tentRadius(shape, 0) * 1.06
  const spread = doorHalf + 0.55
  const segments = 7
  const rings = [
    { radius: skirt * 1.02, level: 0.62 },
    { radius: skirt + 0.07, level: 0.3 },
    { radius: skirt + 0.16, level: 0.04 },
  ]
  const onFloor = (ring: number, segment: number): Vec3 => {
    const angle = doorAngle - spread + (segment / segments) * spread * 2
    const radius = rings[ring]!.radius
    return [shape.x + Math.cos(angle) * radius, floorY, shape.z + Math.sin(angle) * radius]
  }
  for (let ring = 0; ring < rings.length - 1; ring++) {
    const lower = rings[ring]!
    const upper = rings[ring + 1]!
    for (let segment = 0; segment < segments; segment++) {
      const inner0 = onFloor(ring, segment)
      const inner1 = onFloor(ring, segment + 1)
      const outer0 = onFloor(ring + 1, segment)
      const outer1 = onFloor(ring + 1, segment + 1)
      push(inner0, lower.level)
      push(outer0, upper.level)
      push(outer1, upper.level)
      push(inner0, lower.level)
      push(outer1, upper.level)
      push(inner1, lower.level)
    }
  }

  if (tent.window) pushWindowGlow(positions, colors, shape, tent.window, lift)
}

/**
 * 窗里透出来的光：从窗心往外淡，压在窗框后面 ——
 * 方窗是一块暖起来的窗布（木格压在光前面），圆窗是一个亮起来的窗洞（麻绳十字压在光前面）。
 */
export function pushWindowGlow(
  positions: number[],
  colors: number[],
  shape: TentShape,
  kind: 'square' | 'round',
  lift = 0,
): void {
  const push = (point: Vec3, level: number): void => {
    positions.push(point[0], point[1], point[2])
    colors.push(DOOR_GLOW_TINT.r * level, DOOR_GLOW_TINT.g * level, DOOR_GLOW_TINT.b * level)
  }
  const { outward, at } = windowFrame(shape, lift)
  const inner = 0.45
  if (kind === 'square') {
    // 方窗：两圈，心亮边淡（浮在窗布上、木格后面）
    const corners = (scale: number): Vec3[] => [
      at(-WINDOW_HALF * scale, -WINDOW_HALF * scale, 0.008),
      at(WINDOW_HALF * scale, -WINDOW_HALF * scale, 0.008),
      at(WINDOW_HALF * scale, WINDOW_HALF * scale, 0.008),
      at(-WINDOW_HALF * scale, WINDOW_HALF * scale, 0.008),
    ]
    const center = at(0, 0, 0.008)
    const ring = corners(inner)
    for (let index = 0; index < 4; index++) {
      push(center, 1)
      push(ring[(index + 1) % 4]!, 0.7)
      push(ring[index]!, 0.7)
    }
    const edge = corners(1)
    const bleed = corners(1.6)
    for (let index = 0; index < 4; index++) {
      const next = (index + 1) % 4
      quadSide(positions, colors, ring[index]!, ring[next]!, edge[next]!, edge[index]!, DOOR_GLOW_TINT, 1, outward)
      // 漏到窗框外面的一圈柔光：夜里整扇窗读成一个亮点，而不是四个小格
      quadSide(positions, colors, edge[index]!, edge[next]!, bleed[next]!, bleed[index]!, DOOR_GLOW_TINT, 0.22, outward)
    }
    return
  }
  // 圆窗：一圈心（亮）+ 一圈边（淡），圆盘比木圈小一点
  const segments = 12
  const disc = (scale: number, index: number): Vec3 => {
    const angle = (index / segments) * TAU
    return at(Math.cos(angle) * WINDOW_HALF * scale, Math.sin(angle) * WINDOW_HALF * scale, 0.012)
  }
  const center = at(0, 0, 0.012)
  for (let index = 0; index < segments; index++) {
    push(center, 1)
    push(disc(inner, index + 1), 0.72)
    push(disc(inner, index), 0.72)
    quadSide(
      positions,
      colors,
      disc(inner, index),
      disc(inner, index + 1),
      disc(0.98, index + 1),
      disc(0.98, index),
      DOOR_GLOW_TINT,
      1,
      outward,
    )
    // 漏到木圈外面的一圈柔光：夜里窗洞周围那一圈帆布也是暖的
    quadSide(
      positions,
      colors,
      disc(0.98, index),
      disc(0.98, index + 1),
      disc(1.7, index + 1),
      disc(1.7, index),
      DOOR_GLOW_TINT,
      0.2,
      outward,
    )
  }
}

/**
 * 帆布上的一面窗：几顶干活帐篷一眼分得出是哪家 ——
 * `work2` 是一方**浅色窗布**（关着，四道木框加一根竖棂、一根横棂，四格），
 * `work3` 是一面**深色圆窗**（木圈 + 麻绳十字）。
 * 窗是缝在布上的，所以跟帆布一起吃风。
 */
/** 窗的半径（方窗的半边 / 圆窗的内圈）：窗与窗里的光都按它画 */
const WINDOW_HALF = 0.03

/**
 * 窗的平面：正对镜头那一面（跟补丁隔着门各站一边），整扇窗落在一个平面上，
 * 不会跨过帆布的竖缝；挂在腰带与剪齿下面，不被腰带的齿吃掉。
 */
function windowFrame(
  shape: TentShape,
  lift = 0,
): {
  readonly outward: Vec3
  readonly at: (sx: number, sy: number, out: number) => Vec3
} {
  const angle = 0.62 + (shape.yaw ?? 0)
  const t = 0.25
  const radius = tentRadius(shape, t)
  const center: Vec3 = [
    shape.x + Math.cos(angle) * radius,
    BASE_Y + lift + t * shape.height,
    shape.z + Math.sin(angle) * radius,
  ]
  const outward = normalize([Math.cos(angle), 0.5, Math.sin(angle)])
  const across: Vec3 = [-Math.sin(angle), 0, Math.cos(angle)]
  const up = cross(across, outward)
  return {
    outward,
    at: (sx, sy, out) => [
      center[0] + across[0] * sx + up[0] * sy + outward[0] * out,
      center[1] + across[1] * sx + up[1] * sy + outward[1] * out,
      center[2] + across[2] * sx + up[2] * sy + outward[2] * out,
    ],
  }
}

function pushWorkWindow(
  positions: number[],
  colors: number[],
  shape: TentShape,
  kind: 'square' | 'round',
): void {
  const { outward, at } = windowFrame(shape)

  if (kind === 'square') {
    // 窗布：一块缝上去的浅色帆布，关着 —— 一眼看过去是一方亮窗
    const half = WINDOW_HALF
    const cloth = 0.007
    quadSide(
      positions,
      colors,
      at(-half, -half, cloth),
      at(half, -half, cloth),
      at(half, half, cloth),
      at(-half, half, cloth),
      C.canvasShade,
      1.02,
      outward,
    )
    // 木框：四道边框 + 一竖一横两根窗棂 —— 四个格子
    const edge = half + 0.008
    const bar = 0.009
    for (const [from, to] of [
      [at(-edge, -edge, bar), at(edge, -edge, bar)],
      [at(-edge, edge, bar), at(edge, edge, bar)],
      [at(-edge, -edge, bar), at(-edge, edge, bar)],
      [at(edge, -edge, bar), at(edge, edge, bar)],
      [at(0, -edge, bar), at(0, edge, bar)],
      [at(-edge, 0, bar), at(edge, 0, bar)],
    ] as const) {
      pushBeam(positions, colors, from, to, 0.0035, C.woodDark, 6)
    }
    return
  }

  // 圆窗：一圈木框 + 深色窗洞 + 麻绳十字
  const segments = 12
  const inner = WINDOW_HALF
  const outer = WINDOW_HALF + 0.012
  const ringAt = (r: number, index: number): Vec3 => {
    const a = (index / segments) * TAU
    return at(Math.cos(a) * r, Math.sin(a) * r, 0.01)
  }
  for (let index = 0; index < segments; index++) {
    quadSide(
      positions,
      colors,
      ringAt(inner, index),
      ringAt(inner, index + 1),
      ringAt(outer, index + 1),
      ringAt(outer, index),
      C.wood,
      1,
      outward,
    )
  }
  pushPlaneDisc(
    positions,
    colors,
    at(0, 0, 0.008),
    outward,
    inner,
    segments,
    C.door,
  )
  pushBeam(positions, colors, at(-inner, 0, 0.013), at(inner, 0, 0.013), 0.0032, C.rope, 6)
  pushBeam(positions, colors, at(0, -inner, 0.013), at(0, inner, 0.013), 0.0032, C.rope, 6)
}

/**
 * 一块缝补的补丁：干活时被火星烫出的口子，拿一小块帆布补上了，四角缝着针脚。
 *
 * 这是干活帐篷才有的东西 —— 住人的帐篷有人打理，不会带补丁；
 * 它也不用花哨，一块深一档的帆布 + 几针，就够读出「这顶帐篷经常进火星」。
 */
function pushPatch(positions: number[], colors: number[], shape: TentShape): void {
  // 补在门左侧那一面上：右边那一面留给窗（干活帐篷里两顶有窗），别放在背上
  const centerAngle = 2.3 + (shape.yaw ?? 0)
  const spread = 0.3
  const t0 = 0.22
  const t1 = 0.38
  const lift = 0.012
  const at = (a: number, t: number): Vec3 => {
    const radius = tentRadius(shape, t) + lift
    return [
      shape.x + Math.cos(a) * radius,
      BASE_Y + t * shape.height,
      shape.z + Math.sin(a) * radius,
    ]
  }
  const a0 = centerAngle - spread
  const a1 = centerAngle + spread
  const hint: Vec3 = [Math.cos(centerAngle), 0.2, Math.sin(centerAngle)]
  // 补丁是一块方帆布，中间撑起一点鼓感，不是一块平板
  const bl = at(a0, t0)
  const br = at(a1, t0)
  const tr = at(a1, t1)
  const tl = at(a0, t1)
  const mid = at(centerAngle, (t0 + t1) / 2)
  const puffed: Vec3 = [
    mid[0] + Math.cos(centerAngle) * 0.006,
    mid[1] + 0.002,
    mid[2] + Math.sin(centerAngle) * 0.006,
  ]
  tri(positions, colors, bl, br, puffed, C.canvasDeep, 1, hint)
  tri(positions, colors, br, tr, puffed, C.canvasDeep, 1, hint)
  tri(positions, colors, tr, tl, puffed, C.canvasDeep, 1, hint)
  tri(positions, colors, tl, bl, puffed, C.canvasDeep, 1, hint)

  // 缝边：补丁四周一圈浅色窄边，比补丁低一点浮着 —— 读作「这块布是缝上去的」。
  // 细针脚在这个尺寸下会碎成一两点像素，一圈缝边才看得出来。
  const atEdge = (angle: number, height: number): Vec3 => {
    const radius = tentRadius(shape, height) + lift * 0.6
    return [
      shape.x + Math.cos(angle) * radius,
      BASE_Y + height * shape.height,
      shape.z + Math.sin(angle) * radius,
    ]
  }
  const pad = 0.035
  // 左右两条竖缝边
  for (const [from, to] of [
    [a0 - pad, a0],
    [a1, a1 + pad],
  ] as const) {
    quadSide(
      positions,
      colors,
      atEdge(from, t0 - 0.012),
      atEdge(to, t0 - 0.012),
      atEdge(to, t1 + 0.012),
      atEdge(from, t1 + 0.012),
      C.trim,
      1,
      hint,
    )
  }
  // 上下两条横缝边：贴在地面看是一条线，往外挑一点才看得见宽度
  for (const [height, liftUp] of [
    [t0 - 0.02, 0.008],
    [t1 + 0.012, 0.008],
  ] as const) {
    const radius = tentRadius(shape, height) + lift * 0.6
    const y = BASE_Y + height * shape.height
    quadSide(
      positions,
      colors,
      [shape.x + Math.cos(a0) * radius, y, shape.z + Math.sin(a0) * radius],
      [shape.x + Math.cos(a1) * radius, y, shape.z + Math.sin(a1) * radius],
      [shape.x + Math.cos(a1) * (radius + 0.001), y + liftUp, shape.z + Math.sin(a1) * (radius + 0.001)],
      [shape.x + Math.cos(a0) * (radius + 0.001), y + liftUp, shape.z + Math.sin(a0) * (radius + 0.001)],
      C.trim,
      1,
      hint,
    )
  }
}

/** 帐篷上挂的徽记：赤陶圆牌 + 浅色牌心，门旁那一面朝外 */
function pushEmblem(positions: number[], colors: number[], shape: TentShape): void {
  const angle = 0.6 + (shape.yaw ?? 0)
  const t = 0.44
  const radius = tentRadius(shape, t)
  const center: Vec3 = [
    shape.x + Math.cos(angle) * (radius + 0.008),
    BASE_Y + t * shape.height,
    shape.z + Math.sin(angle) * (radius + 0.008),
  ]
  const normal: Vec3 = [
    Math.cos(angle) * shape.height,
    shape.radius,
    Math.sin(angle) * shape.height,
  ]
  pushPlaneDisc(positions, colors, center, normal, 0.072, 10, C.band)
  const inner: Vec3 = [
    center[0] + normal[0] * 0.004,
    center[1] + normal[1] * 0.004,
    center[2] + normal[2] * 0.004,
  ]
  pushPlaneDisc(positions, colors, inner, normal, 0.042, 10, C.trim)
}

