/**
 * 帐篷的纹饰：腰带下的短竖纹 / 剪齿 / 麻绳箍、花边、补丁与徽记。
 */
import { tri, quadSide } from '@src/game/models/kit/light'
import { BASE_Y } from '@src/game/models/kit/palette'
import { pushBeam, pushPlaneDisc } from '@src/game/models/kit/primitives'
import { TAU, cross, normalize, type Vec3 } from '@src/game/models/kit/geometry'
import type { TentFabric } from './tentPalette'
import { tentDoorAngle, tentPoint, tentRadius, tentVertex, type TentEmblem, type TentShape } from './tentRecipe'

/**
 * 干活帐篷的纹饰：三种各一样，都挂在腰带下沿 ——
 * 短竖纹（最素）、剪出来的齿（指向下，不像住人那顶有浅色描边）、麻绳箍（绕一圈绳）。
 *
 * 位置由 `TENT_RECIPES` 的 `trimTops` 给，所以换一顶帐篷只要在表里添一行。
 */
export function pushTrim(
  positions: number[],
  colors: number[],
  shape: TentShape,
  trim: 'strokes' | 'teeth' | 'rope',
  tops: readonly number[],
  fabric: TentFabric,
): void {
  for (const top of tops) {
    if (trim === 'strokes') pushTrimStrokes(positions, colors, shape, top, fabric)
    else if (trim === 'teeth') pushTrimTeeth(positions, colors, shape, top, fabric)
    else pushTrimRope(positions, colors, shape, top, fabric)
  }
}

/**
 * 住人两档的花边：一排浅色小三角从腰带下沿往上立起来 ——
 * 一面两道、位置错开，远看是一条连续的缎带而不是几枚大三角。
 * 它是绣在布上的，所以跟着帆布一起吃风（调用点落在帆布的吃风区间里）。
 */
export function pushValance(
  positions: number[],
  colors: number[],
  shape: TentShape,
  t0: number,
  t1: number,
  fabric: TentFabric,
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
        fabric.trim,
        1,
        hint,
      )
    }
  }
}

/** work1 的短竖纹：腰带下缘挂一圈短短的竖道子，隔一面一道 */
function pushTrimStrokes(
  positions: number[],
  colors: number[],
  shape: TentShape,
  top: number,
  fabric: TentFabric,
): void {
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
      fabric.canvasDeep,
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
function pushTrimTeeth(
  positions: number[],
  colors: number[],
  shape: TentShape,
  top: number,
  fabric: TentFabric,
): void {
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
      fabric.canvasDeep,
      1,
      hint,
    )
  }
}

/**
 * work3 的麻绳箍：一道麻绳绕帐篷一圈，压在帆布上 —— 束住的是布，也是这顶帐篷的做工。
 * 按面数分段的短绳首尾相接，跟围栏的横杆是同一根绳子。
 */
function pushTrimRope(
  positions: number[],
  colors: number[],
  shape: TentShape,
  top: number,
  fabric: TentFabric,
): void {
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
      fabric.rope,
      6,
    )
  }
}

/**
 * 一块缝补的补丁：干活时被火星烫出的口子，拿一小块帆布补上了，四角缝着针脚。
 *
 * 这是干活帐篷才有的东西 —— 住人的帐篷有人打理，不会带补丁；
 * 它也不用花哨，一块深一档的帆布 + 几针，就够读出「这顶帐篷经常进火星」。
 */
export function pushPatch(
  positions: number[],
  colors: number[],
  shape: TentShape,
  fabric: TentFabric,
): void {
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
  tri(positions, colors, bl, br, puffed, fabric.canvasDeep, 1, hint)
  tri(positions, colors, br, tr, puffed, fabric.canvasDeep, 1, hint)
  tri(positions, colors, tr, tl, puffed, fabric.canvasDeep, 1, hint)
  tri(positions, colors, tl, bl, puffed, fabric.canvasDeep, 1, hint)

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
      fabric.trim,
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
      fabric.trim,
      1,
      hint,
    )
  }
}

/** 缝在帆布上的圆牌，图案沿锥面切平面绘制。 */
export function pushEmblem(
  positions: number[],
  colors: number[],
  shape: TentShape,
  fabric: TentFabric,
  emblem: TentEmblem,
): void {
  const angle = emblem === 'disc' ? 0.6 + (shape.yaw ?? 0) : tentDoorAngle(shape)
  const t = emblem === 'disc' ? 0.44 : 0.54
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
  const tradeBadge = emblem === 'bricks' || emblem === 'hammer'
  const badge = tradeBadge ? shape.radius * 0.255 : emblem === 'flower' ? shape.radius * 0.216
    : emblem === 'disc' || emblem === 'star' ? 0.072 : 0.089
  const face = emblem === 'flower' || tradeBadge ? normalize(normal) : normal
  pushPlaneDisc(positions, colors, center, face, badge, 10, fabric.band)
  const inner: Vec3 = [
    center[0] + normal[0] * 0.004,
    center[1] + normal[1] * 0.004,
    center[2] + normal[2] * 0.004,
  ]
  if (emblem === 'disc') return pushPlaneDisc(positions, colors, inner, normal, 0.042, 10, fabric.trim)
  const across: Vec3 = [-Math.sin(angle), 0, Math.cos(angle)]
  const up = normalize(cross(across, normal))
  const at = (x: number, y: number): Vec3 => [
    inner[0] + x * across[0] + y * up[0], inner[1] + y * up[1], inner[2] + x * across[2] + y * up[2],
  ]
  if (emblem === 'hammer') {
    const point = (x: number, y: number) => at((0.87 * x - 0.5 * y) * badge, (0.5 * x + 0.87 * y) * badge)
    quadSide(positions, colors, point(-0.13, -0.76), point(0.13, -0.76), point(0.13, 0.12), point(-0.13, 0.12), fabric.trim, 1.2, normal)
    quadSide(positions, colors, point(-0.6, 0.12), point(0.6, 0.12), point(0.6, 0.55), point(-0.6, 0.55), fabric.canvas, 1.2, normal)
    return
  }
  if (emblem === 'bricks') {
    for (const x of [-0.38, 0.38, 0]) {
      const y = x === 0 ? 0.05 : -0.44
      const l = (x - 0.33) * badge, r = (x + 0.33) * badge
      const bottom = y * badge, top = (y + 0.39) * badge
      quadSide(positions, colors, at(l, bottom), at(r, bottom), at(r, top), at(l, top),
        x === 0 ? fabric.trim : fabric.canvas, 1.2, normal)
    }
    return
  }
  if (emblem === 'peak') {
    tri(positions, colors, at(-0.07, -0.034), at(-0.039, 0.026), at(-0.026, -0.034), fabric.trim, 1.15, normal)
    tri(positions, colors, at(-0.026, -0.034), at(0.019, 0.057), at(0.068, -0.034), fabric.canvas, 1.2, normal)
    return
  }
  if (emblem === 'parcel') {
    for (const side of [-1, 1]) {
      const l = side * 0.009, r = side * 0.05
      quadSide(positions, colors, at(l, -0.046), at(r, -0.046), at(r, 0.01), at(l, 0.01), fabric.trim, 1.2, normal)
      quadSide(positions, colors, at(l, 0.018), at(r, 0.018), at(r, 0.041), at(l, 0.041), fabric.canvas, 1.2, normal)
    }
    return
  }
  if (emblem === 'flower') {
    for (let i = 0; i < 5; i++) {
      const a = TAU * i / 5
      const x = Math.sin(a) * badge * 0.48
      const y = Math.cos(a) * badge * 0.48
      pushPlaneDisc(positions, colors, at(x, y), face, badge * 0.294, 6, fabric.canvas)
    }
    const heart: Vec3 = [inner[0] + face[0] * 0.002, inner[1] + face[1] * 0.002, inner[2] + face[2] * 0.002]
    return pushPlaneDisc(positions, colors, heart, face, badge * 0.24, 8, fabric.trim)
  }
  if (emblem === 'pine') {
    const crown = [[0, 0.07], [0.037, 0.012], [0.022, 0.012], [0.048, -0.014],
      [0.031, -0.014], [0.057, -0.042], [0, -0.042]] as const
    for (const side of [-1, 1]) {
      for (let i = 1; i < crown.length; i++) {
        const [ax, ay] = crown[i - 1]!
        const [bx, by] = crown[i]!
        tri(positions, colors, inner, at(ax * side, ay), at(bx * side, by), fabric.trim, 1.2, normal)
      }
    }
    return
  }
  const corner = (index: number): Vec3 => {
    const a = index * Math.PI / 4
    const r = index % 2 === 0 ? 0.06 : 0.024
    return at(r * Math.cos(a), r * Math.sin(a))
  }
  for (let i = 0; i < 8; i++) tri(positions, colors, inner, corner(i), corner(i + 1), fabric.trim, 1.25, normal)
}
