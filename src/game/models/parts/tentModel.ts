/**
 * 帐篷件：营地用的那处帆布主体。
 *
 * 各档帐篷画在同一处 —— 同一套做法：多面锥、帆布竖缝、双层垂裙、削细的支杆与拉绳、
 * 烟口领、同一份调色板。基础营地 `hearth` 用宽门、圆窗、金边赤陶裙与星纹，
 * 林场 `forester` 用绿金松徽，采石场 `quarry` 用蓝金山徽，采土场与砖窑 `clay` 用杏橙砖徽，采矿场与工坊 `iron` 用孔雀蓝锤徽，居所 `family` 用拼色花徽；其余各档如下：
 *
 * | | 精致 `living` | 家常 `home` | 小帐 `mini` | 高帐 `tall` | 圆帐 `round` | 彩纹帐 `painted` | `work1` | `work2` | `work3` | `work4` | `work5` |
 * | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
 * | 腰带 | 三道赤陶腰 | 两道赤陶腰 | 一道赤陶腰 | 两道细腰提到肩上 | 无（两道麻绳箍） | 两道**宽**腰带 | 一道**麻绳色**宽腰带 | 金边宽腰带 | 移到裙边 + 顶上一道收口 | **宽腰带提到肩下** + 裙边一道细腰 | 两道**压在腰下**的带 |
 * | 纹饰 | 两道花边 | 一道花边 | 一道花边 | 一道长花边 | — | 腰下一圈短竖纹 | 腰下一圈短竖纹 | 腰带下沿剪一排齿（朝下） | **两道**麻绳箍 | 高腰带下一圈短竖纹 | 下带剪一排齿 |
 * | 门 | 窄门洞 + 两根门框杆 | 窄门洞 + 两根细门框杆 | 宽门洞，光口 | 窄门洞 + 两根门框杆 | 宽门洞，光口 | 窄门洞 + 一根门轴杆 | 宽门洞，光口 | 宽门洞 + 两根门框杆 | 最宽门洞 + 两根短门框 | 窄门洞 + 一根门轴杆 | 宽门洞，光口 |
 * | 窗 | 无（门旁一枚赤陶圆牌） | 无 | 无 | 无 | **圆窗**：木圈 + 深色洞 + 麻绳十字 | **方窗**：浅色窗布 + 深木格 | **无** | **方窗**：浅色窗布 + 深木格 | **圆窗**：木圈 + 深色洞 + 麻绳十字 | **无** | **圆窗** |
 * | 其它 | — | — | — | — | 补丁 | 补丁 | 补丁 | 货箱徽记 | 补丁 | 补丁 | 补丁 |
 *
 * 差别写在 `TENT_RECIPES` 里（剖面 / 花边 / 纹饰 / 门 / 窗 / 徽记 / 补丁），不是几份画法 ——
 * 加一顶新的帐篷只需在表里多一行，公共画法一行不改。这样它们看上去才像一家人，
 * 又各自认得出是谁家的。
 */
import { quadSide, tri } from '@src/game/models/kit/light'
import { BASE_Y, PATCH_Y } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushPebble } from '@src/game/models/kit/primitives'
import { TAU, wobble, type SwayRange, type Vec3 } from '@src/game/models/kit/geometry'
import {
  C,
  TENT_RECIPES,
  tentDoorAngle,
  tentRadius,
  tentVertex,
  type TentShape,
  type TentSway,
  type TentVariant,
} from './tentRecipe'
import { SEAM_RINGS, pushCanvasSeams, pushTentSkirt, shadeCanvas } from './tentCanvas'
import { pushEmblem, pushPatch, pushTrim, pushValance } from './tentDecor'
import { pushWorkWindow } from './tentGlow'
import { TENT_FABRIC, type TentFabric } from './tentPalette'

export { tentDoorAngle, tentRadius, tentVertex } from './tentRecipe'
export type { TentShape, TentSway, TentVariant } from './tentRecipe'
export { canvasRollSpot, pushCanvasRoll, pushTentCanvas, pushTentFrame } from './tentFrame'
export { DOOR_GLOW_TINT, pushTentGlow, pushWindowGlow } from './tentGlow'
export type { DoorGlowPlacement } from './tentGlow'

/**
 * 帐篷本体：帆布锥 + 一圈垂下的裙边 + 烟口领 + 门口的帘 + 六根支杆（带拉绳与地钉）。
 * 门朝 +z。
 */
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
 * 陆上五座建筑的 `body` 都是这三行 —— 所以只写这一处。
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
  fabric: TentFabric = TENT_FABRIC,
): TentSway {
  const recipe = TENT_RECIPES[variant]
  const rings = recipe.rings
  const cloth = recipe.cloth === 'work' ? fabric.workCloth : fabric.cloth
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
      const strip = ring.ink === 'canvas' ? cloth[index % cloth.length]! : fabric[ring.ink]
      quadSide(positions, colors, v0, v1, u1, u0, strip, index % 2 === 0 ? 1 : 0.9925, hint)
    }
  }

  // 花边：腰带边上立起一排浅色小三角 —— 「带装饰的帐篷」最显眼的那几道花边
  for (const band of recipe.valance ?? []) pushValance(positions, colors, shape, band.t0, band.t1, fabric)

  // 帆布竖缝：相邻两个面之间的一道道压条（布是缝起来的，不是一张无缝的锥）
  pushCanvasSeams(positions, colors, shape, SEAM_RINGS, fabric)

  // 帆布面到裙边为止：裙边压在地上，钉死不动
  const canvasFaces = { start: canvasStart, end: positions.length / 3 }

  // 裙边：帆布落地时堆出来的一圈褶（两态共用，画法在 `pushTentSkirt`）
  pushTentSkirt(positions, colors, shape, fabric)
  shadeCanvas(positions, colors, canvasStart, shape)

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
    quadSide(positions, colors, low(angle), low(nextAngle), high(nextAngle), high(angle), fabric.canvasDeep, 1, [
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

  // 门框两侧的帘布收在半腰，绑带贴着折脊。
  const drape = recipe.drape ?? 1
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
    const hint: Vec3 = [Math.cos(doorAngle), 0.35, Math.sin(doorAngle)]
    const fold = (t: number, spread: number) => [
      surface(side * half, t, 0.014),
      surface(side * (half + spread * 0.45 * drape), t, 0.027 * drape),
      surface(side * (half + spread * drape), t, 0.012),
    ] as const
    const hem = fold(0, 0.16)
    const waist = fold(0.18, 0.065)
    const head = fold(0.404, 0.22)
    for (const [a, b] of [[hem, waist], [waist, head]] as const) {
      quadSide(positions, colors, a[0], a[1], b[1], b[0], fabric.canvasShade, 0.85, hint)
      quadSide(positions, colors, a[1], a[2], b[2], b[1], fabric.trim, 1, hint)
    }
    if (recipe.drape) {
      for (const end of [waist[0], waist[2]]) {
        pushBeam(positions, colors, end, waist[1], 0.008 * drape, fabric.band, 5)
      }
    } else {
      pushBeam(positions, colors, waist[0], waist[2], 0.008, fabric.band, 5)
    }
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
    surface(-0.28 * drape, rollY, 0.019 * drape),
    surface(0.28 * drape, rollY, 0.019 * drape),
    0.015 * drape,
    fabric.canvasDeep,
    6,
    fabric.canvasShade,
  )
  const swayEnd = positions.length / 3
  for (const side of [-0.15, 0.15]) {
    pushBeam(
      positions,
      colors,
      surface(side * drape, rollY - 0.018 * drape, 0.027 * drape),
      surface(side * drape, rollY + 0.022 * drape, 0.027 * drape),
      0.005 * drape,
      fabric.rope,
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
    // 绳压深一档、钉用木本色、钉脚压一颗小石：这一组才读成「钉在地上」
    pushBeam(positions, colors, tip, [peg[0], peg[1] + 0.04, peg[2]], 0.005, fabric.rope, 6)
    pushBeam(positions, colors, peg, [peg[0], peg[1] + 0.075, peg[2]], 0.011, C.wood, 6)
    pushPebble(positions, colors, peg[0] + 0.018, peg[2] + 0.012, 0.018, 0.013, C.stone, PATCH_Y + 0.002)
  }

  // 缝在帆布上的东西：跟布面同一套柔度，否则风一吹这些就从腰带上漂走了
  const decorStart = positions.length / 3
  // 干活的五档：顺着腰带剪的纹饰 + 那块补丁（火星烫的洞，干活的记号）
  if (recipe.trim) pushTrim(positions, colors, shape, recipe.trim, recipe.trimTops ?? [], fabric)
  if (recipe.patch) pushPatch(positions, colors, shape, fabric)
  if (recipe.window) pushWorkWindow(positions, colors, shape, recipe.window, fabric)
  if (recipe.emblem) pushEmblem(positions, colors, shape, fabric, recipe.emblem)
  return {
    canvas: [canvasFaces, { start: decorStart, end: positions.length / 3 }],
    roll: { start: swayStart, end: swayEnd },
    doorHalf: half,
    window: recipe.window,
  }
}
