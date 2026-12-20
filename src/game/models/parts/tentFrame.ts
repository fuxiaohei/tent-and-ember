/**
 * 建造态：立起来的骨架、蒙了一半的帆布，以及搁在脚边的卷布。
 */
import { quadSide } from '@src/game/models/kit/light'
import { BASE_Y } from '@src/game/models/kit/palette'
import { pushBeam, pushCone, pushPebble } from '@src/game/models/kit/primitives'
import { TAU, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { C, tentDoorAngle, tentRadius, tentVertex, type TentShape } from './tentRecipe'
import { TENT_FABRIC, type TentFabric } from './tentPalette'
import { SEAM_RINGS, pushCanvasSeams, pushTentSkirt, shadeCanvas } from './tentCanvas'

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
export function pushTentCanvas(
  positions: number[],
  colors: number[],
  shape: TentShape,
  fabric: TentFabric = TENT_FABRIC,
): void {
  const sides = shape.sides

  const canvasStart = positions.length / 3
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
        level === 0 ? fabric.canvasShade : fabric.canvas,
        index % 2 === 0 ? 1 : 0.985,
        hint,
      )
    }
  }

  // 帆布竖缝：蒙上去的这半幅布也是缝起来的
  pushCanvasSeams(
    positions,
    colors,
    shape,
    SEAM_RINGS.filter((t) => t < CANVAS_RINGS[CANVAS_RINGS.length - 1]!),
    fabric,
  )

  // 裙边：帆布落地时堆出来的一圈褶（两态共用，画法在 `pushTentSkirt`）
  pushTentSkirt(positions, colors, shape, fabric)
  shadeCanvas(positions, colors, canvasStart, shape)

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
      fabric.canvasDeep,
      1,
      [Math.cos(angle), 0.3, Math.sin(angle)],
    )
  }
}

export function canvasRollSpot(shape: TentShape, angle: number) {
  const distance = tentRadius(shape, 0) * 1.05 + 0.12
  return { x: shape.x + Math.cos(angle) * distance, z: shape.z + Math.sin(angle) * distance }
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
  fabric: TentFabric = TENT_FABRIC,
  half = 0.17,
): void {
  const { x, z } = canvasRollSpot(shape, angle)
  const center: Vec3 = [x, BASE_Y + 0.05, z]
  const sides = 8
  const segments = 6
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
        index % 2 === 0 ? fabric.canvas : fabric.canvasShade,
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
      fabric.rope,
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
