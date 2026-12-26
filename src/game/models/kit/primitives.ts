/**
 * 通用图元：圆盘、圆柱、原木、方板、圆锥、石头这些「一件东西」的画法。
 * 只往调用方给的数组里推顶点，不建几何、不含材质；明暗走 `kit/light.ts` 的假光照。
 */
import type { Color } from 'three/webgpu'
import { quadSide, tri } from '@src/game/models/kit/light'
import { BASE_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  TAU,
  cross,
  normalize,
  polarPoint,
  wobble,
  type Vec3,
} from '@src/game/models/kit/geometry'

/** 二十面体（12 角 / 20 面）：单位球面上的基形，细分 / 扰动后做石头、云团这类团块 */
export interface PolyBase {
  readonly vertices: readonly Vec3[]
  readonly faces: readonly (readonly [number, number, number])[]
}

export const ICOSAHEDRON: PolyBase = (() => {
  const PHI = (1 + Math.sqrt(5)) / 2
  const raw: Vec3[] = [
    [-1, PHI, 0],
    [1, PHI, 0],
    [-1, -PHI, 0],
    [1, -PHI, 0],
    [0, -1, PHI],
    [0, 1, PHI],
    [0, -1, -PHI],
    [0, 1, -PHI],
    [PHI, 0, -1],
    [PHI, 0, 1],
    [-PHI, 0, -1],
    [-PHI, 0, 1],
  ]
  const radius = Math.hypot(1, PHI)
  const vertices = raw.map((v) => [v[0] / radius, v[1] / radius, v[2] / radius] as Vec3)
  const faces: readonly (readonly [number, number, number])[] = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ]
  return { vertices, faces }
})()

/** 正面朝 +z，前两点之间留一块平面放五官和衣饰。 */
export function oval(y: number, rx: number, rz: number, z = 0, x = 0): Vec3[] {
  return [
    [x + rx * 0.54, y, z + rz], [x - rx * 0.54, y, z + rz],
    [x - rx, y, z + rz * 0.44], [x - rx, y, z - rz * 0.44],
    [x - rx * 0.54, y, z - rz], [x + rx * 0.54, y, z - rz],
    [x + rx, y, z - rz * 0.44], [x + rx, y, z + rz * 0.44],
  ]
}

export function wrap(positions: number[], colors: number[], bottom: Vec3[], top: Vec3[], color: Color): void {
  for (let i = 0; i < bottom.length; i++) {
    const j = (i + 1) % bottom.length
    const a = bottom[i]!
    const b = bottom[j]!
    quadSide(positions, colors, a, b, top[j]!, top[i]!, color, 1, [b[2] - a[2], 0, a[0] - b[0]])
  }
}

export function cap(positions: number[], colors: number[], ring: Vec3[], tip: Vec3, color: Color, hint: Vec3 = [0, 1, 0]): void {
  for (let i = 0; i < ring.length; i++) {
    tri(positions, colors, ring[i]!, ring[(i + 1) % ring.length]!, tip, color, 1, hint)
  }
}

/** 贴地圆盘：朝上的扇面（泥地、灰烬、光池共用） */
export function pushDisc(
  positions: number[],
  colors: number[],
  cx: number,
  cz: number,
  radius: number,
  sides: number,
  y: number,
  base: Color,
  bias = 1,
  seed = 0,
): void {
  const center: Vec3 = [cx, y, cz]
  const at = (index: number): Vec3 => {
    const angle = (index / sides) * TAU
    const r = radius * (1 + wobble(index % sides, seed) * 0.03)
    return [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r]
  }
  for (let index = 0; index < sides; index++) {
    tri(positions, colors, center, at(index + 1), at(index), base, bias, [0, 1, 0])
  }
}

/**
 * 贴在任意平面上的小圆牌：给法线方向，自己搭一组切向基。
 * 帐篷上的徽记、原木的年轮都用它。
 */
export function pushPlaneDisc(
  positions: number[],
  colors: number[],
  center: Vec3,
  normal: Vec3,
  radius: number,
  sides: number,
  base: Color,
): void {
  const up: Vec3 = Math.abs(normal[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
  const t1 = normalize(cross(up, normal))
  const t2 = cross(normal, t1)
  const at = (index: number): Vec3 => {
    const angle = (index / sides) * TAU
    const cos = Math.cos(angle) * radius
    const sin = Math.sin(angle) * radius
    return [
      center[0] + t1[0] * cos + t2[0] * sin,
      center[1] + t1[1] * cos + t2[1] * sin,
      center[2] + t1[2] * cos + t2[2] * sin,
    ]
  }
  for (let index = 0; index < sides; index++) {
    tri(positions, colors, center, at(index + 1), at(index), base, 1, normal)
  }
}

/**
 * 一段圆木 / 立柱：任意两点之间的细圆柱，端面可单独给个浅色（年轮）。
 * `cap` 为 true 时两端补上端面 —— 支杆、横杆都用得上。
 */
export function pushBeam(
  positions: number[],
  colors: number[],
  from: Vec3,
  to: Vec3,
  radius: number,
  base: Color,
  sides = 6,
  endColor?: Color,
): void {
  const ax = to[0] - from[0]
  const ay = to[1] - from[1]
  const az = to[2] - from[2]
  const length = Math.hypot(ax, ay, az) || 1
  const axis: Vec3 = [ax / length, ay / length, az / length]
  // 找一个与轴不平行的参考向量，叉出两个正交基
  const ref: Vec3 = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
  const n1 = normalize(cross(ref, axis))
  const n2 = cross(axis, n1)
  const ring = (base3: Vec3, index: number): Vec3 => {
    const angle = (index / sides) * TAU
    const cos = Math.cos(angle) * radius
    const sin = Math.sin(angle) * radius
    return [
      base3[0] + n1[0] * cos + n2[0] * sin,
      base3[1] + n1[1] * cos + n2[1] * sin,
      base3[2] + n1[2] * cos + n2[2] * sin,
    ]
  }
  for (let index = 0; index < sides; index++) {
    const angle = ((index + 0.5) / sides) * TAU
    const hint: Vec3 = [
      n1[0] * Math.cos(angle) + n2[0] * Math.sin(angle),
      n1[1] * Math.cos(angle) + n2[1] * Math.sin(angle),
      n1[2] * Math.cos(angle) + n2[2] * Math.sin(angle),
    ]
    quadSide(
      positions,
      colors,
      ring(from, index),
      ring(from, index + 1),
      ring(to, index + 1),
      ring(to, index),
      base,
      1,
      hint,
    )
  }
  if (endColor === undefined) return
  const downHint: Vec3 = [-axis[0], -axis[1], -axis[2]]
  for (let index = 0; index < sides; index++) {
    tri(positions, colors, from, ring(from, index), ring(from, index + 1), endColor, 1, downHint)
    tri(positions, colors, to, ring(to, index + 1), ring(to, index), endColor, 1, axis)
  }
}

/**
 * 一根木头：树皮色的杆 + 两端锯平的年轮（浅色端面上再压一枚更浅的芯）。
 * 端头的年轮是「这是木头不是石头」的唯一记号。`core = false` 只留端面不压芯 ——
 * 成垛的原木、锯木架上那根都这么省面。
 */
export function pushLog(
  positions: number[],
  colors: number[],
  from: Vec3,
  to: Vec3,
  radius: number,
  sides = 8,
  bark: Color = PALETTE.bark,
  core = true,
): void {
  pushBeam(positions, colors, from, to, radius, bark, sides, PALETTE.endGrain)
  if (!core) return
  const axis = normalize([to[0] - from[0], to[1] - from[1], to[2] - from[2]])
  for (const [center, dir] of [
    [from, -1],
    [to, 1],
  ] as const) {
    pushPlaneDisc(
      positions,
      colors,
      [center[0] + axis[0] * 0.004 * dir, center[1], center[2] + axis[2] * 0.004 * dir],
      [axis[0] * dir, axis[1] * dir, axis[2] * dir],
      radius * 0.55,
      sides,
      PALETTE.trim,
    )
  }
}

/**
 * 一条朝上的平环带（annulus）：内圈 → 外圈。
 * 口沿压边、编箍、绳圈、夯痕这些「一圈窄边」都用它 —— 别处再手写一遍三角形容易接反。
 */
export function pushRingBand(
  positions: number[],
  colors: number[],
  cx: number,
  cz: number,
  inner: number,
  outer: number,
  y: number,
  sides: number,
  base: Color,
  bias = 1,
): void {
  for (let index = 0; index < sides; index++) {
    const a0 = (index / sides) * TAU
    const a1 = ((index + 1) / sides) * TAU
    tri(positions, colors, polarPoint(cx, cz, inner, a0, y), polarPoint(cx, cz, outer, a1, y), polarPoint(cx, cz, outer, a0, y), base, bias, [0, 1, 0])
    tri(positions, colors, polarPoint(cx, cz, inner, a0, y), polarPoint(cx, cz, inner, a1, y), polarPoint(cx, cz, outer, a1, y), base, bias, [0, 1, 0])
  }
}

/** 圆锥：旗杆尖帽、桩帽用（底半径 → 0） */
export function pushCone(
  positions: number[],
  colors: number[],
  cx: number,
  cz: number,
  radius: number,
  y0: number,
  height: number,
  sides: number,
  base: Color,
): void {
  const apex: Vec3 = [cx, y0 + height, cz]
  const at = (index: number, y: number, r: number): Vec3 => {
    const angle = (index / sides) * TAU
    return [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r]
  }
  for (let index = 0; index < sides; index++) {
    const angle = ((index + 0.5) / sides) * TAU
    tri(
      positions,
      colors,
      apex,
      at(index, y0, radius),
      at(index + 1, y0, radius),
      base,
      1,
      [Math.cos(angle), 0.4, Math.sin(angle)],
    )
  }
}

/**
 * 一块矮胖的石头：底圈 → 收腰圈 → 顶圈 → 尖顶。
 * 三圈六边，低面数下仍是个圆滚滚的鹅卵石，而不是一块压扁的方块。
 */
export function pushPebble(
  positions: number[],
  colors: number[],
  cx: number,
  cz: number,
  radius: number,
  height: number,
  base: Color,
  y: number,
): void {
  const sides = 6
  const ring = (index: number, level: number, r: number): Vec3 => {
    const angle = (index / sides) * TAU
    const wob = 0.88 + wobble(index % sides + level * 7, 5) * 0.22
    return [cx + Math.cos(angle) * r * wob, y + height * level, cz + Math.sin(angle) * r * wob]
  }
  const levels: readonly { readonly level: number; readonly scale: number }[] = [
    { level: 0, scale: 1 },
    { level: 0.42, scale: 0.95 },
    { level: 0.74, scale: 0.68 },
  ]
  for (let level = 0; level < levels.length - 1; level++) {
    const lower = levels[level]!
    const upper = levels[level + 1]!
    for (let index = 0; index < sides; index++) {
      const angle = ((index + 0.5) / sides) * TAU
      quadSide(
        positions,
        colors,
        ring(index, lower.level, radius * lower.scale),
        ring(index + 1, lower.level, radius * lower.scale),
        ring(index + 1, upper.level, radius * upper.scale),
        ring(index, upper.level, radius * upper.scale),
        base,
        1,
        [Math.cos(angle), 0.6, Math.sin(angle)],
      )
    }
  }
  const top = levels[levels.length - 1]!
  const apex: Vec3 = [cx, y + height, cz]
  for (let index = 0; index < sides; index++) {
    tri(
      positions,
      colors,
      ring(index, top.level, radius * top.scale),
      ring(index + 1, top.level, radius * top.scale),
      apex,
      base,
      1.06,
      [0, 1, 0],
    )
  }
}

/**
 * 立件脚下压的一圈石头：杆子落地的那处收尾 —— 石皮与石肉交替，像特意搬过来的。
 * 旗杆与图腾柱共用，只差环半径与块头。
 */
export function pushStoneFoot(
  positions: number[],
  colors: number[],
  cx: number,
  cz: number,
  ring: number,
  size: number,
  count: number,
  angleOffset: number,
): void {
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * TAU + angleOffset
    const [x, , z] = polarPoint(cx, cz, ring, angle, 0)
    pushPebble(
      positions,
      colors,
      x,
      z,
      size,
      size * 0.9,
      index % 2 === 0 ? PALETTE.stone : PALETTE.stoneDark,
      PATCH_Y + 0.002,
    )
  }
}

/**
 * 一块方板：长沿局部 x、厚沿局部 y、宽沿局部 z；先绕局部 x 抬 `pitch`，再绕 y 转 `yaw`。
 *
 * 铺板的台面、屋顶的木板、水车的桨叶、堆起来的方木都走这一份 ——
 * 它们本来就不是圆柱，拿 `pushBeam` 顶上去只会看成一根横放的木头。
 * `pitch` 是抬头 / 低头：屋顶起脊靠它，桨叶绕轴转一圈也靠它。
 * 材质是双面的，所以不纠结绕序；明暗只靠每面给的法线（朝天的亮一档、朝地的压一档）。
 */
export function pushSlab(
  positions: number[],
  colors: number[],
  center: Vec3,
  size: readonly [number, number, number],
  yaw: number,
  base: Color,
  pitch = 0,
): void {
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2]
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  /** 局部点 → 世界：抬头（绕局部 x）→ 转向（绕 y）→ 挪到中心 */
  const place = (lx: number, ly: number, lz: number): Vec3 => {
    const py = ly * cp - lz * sp
    const pz = ly * sp + lz * cp
    return [center[0] + lx * cos - pz * sin, center[1] + py, center[2] + lx * sin + pz * cos]
  }
  /** 局部方向 → 世界：只转不移 */
  const dir = (lx: number, ly: number, lz: number): Vec3 => {
    const py = ly * cp - lz * sp
    const pz = ly * sp + lz * cp
    return [lx * cos - pz * sin, py, lx * sin + pz * cos]
  }
  const quad = (
    a: Vec3,
    b: Vec3,
    c: Vec3,
    d: Vec3,
    normal: Vec3,
    bias: number,
  ): void => {
    quadSide(positions, colors, a, b, c, d, base, bias, normal)
  }
  // 六个面：±z 与 ±x 是棱面，±y 是两块大面（板子的正面与底面）
  quad(place(-hx, -hy, hz), place(hx, -hy, hz), place(hx, hy, hz), place(-hx, hy, hz), dir(0, 0, 1), 0.94)
  quad(place(-hx, -hy, -hz), place(hx, -hy, -hz), place(hx, hy, -hz), place(-hx, hy, -hz), dir(0, 0, -1), 0.94)
  quad(place(-hx, -hy, -hz), place(-hx, -hy, hz), place(-hx, hy, hz), place(-hx, hy, -hz), dir(-1, 0, 0), 0.9)
  quad(place(hx, -hy, -hz), place(hx, -hy, hz), place(hx, hy, hz), place(hx, hy, -hz), dir(1, 0, 0), 0.9)
  quad(place(-hx, hy, -hz), place(hx, hy, -hz), place(hx, hy, hz), place(-hx, hy, hz), dir(0, 1, 0), 1.06)
  quad(place(-hx, -hy, -hz), place(hx, -hy, -hz), place(hx, -hy, hz), place(-hx, -hy, hz), dir(0, -1, 0), 0.8)
}

/**
 * 一只木桶：鼓腹拼板 + 两道箍，`top` 决定桶口是木盖 / 水面 / 空着；
 * `lying` 时横过来、端面朝着路上。仓库的货桶、渔场的鱼桶、住家的水桶都走这一份。
 */
export interface BarrelSpot {
  readonly x: number
  readonly z: number
  readonly radius: number
  readonly height: number
  readonly lying?: boolean
  readonly top?: 'lid' | 'water' | 'none'
}

export function pushBarrel(positions: number[], colors: number[], barrel: BarrelSpot, bottom = BASE_Y + 0.003): void {
  const { x, z, radius, height } = barrel
  const sides = 10
  const at = (i: number, t: number, scale: number): Vec3 => {
    const angle = TAU * i / sides
    const u = Math.cos(angle) * radius * scale
    const v = Math.sin(angle) * radius * scale
    return barrel.lying
      ? [x + (t - 0.5) * height, bottom + radius + u, z + v]
      : [x + u, bottom + height * t, z + v]
  }
  for (let i = 0; i < sides; i++) {
    const angle = TAU * (i + 0.5) / sides
    const hint: Vec3 = barrel.lying ? [0, Math.cos(angle), Math.sin(angle)] : [Math.cos(angle), 0, Math.sin(angle)]
    const strip = (a: number, ra: number, b: number, rb: number, tone: Color, bias: number) => {
      quadSide(positions, colors, at(i, a, ra), at(i + 1, a, ra), at(i + 1, b, rb), at(i, b, rb), tone, bias, hint)
    }
    const stave = i % 2 === 0 ? PALETTE.wood : PALETTE.woodLight
    strip(0, 0.86, 0.5, 1, stave, 0.88)
    strip(0.5, 1, 1, 0.86, stave, 1)
    strip(0.15, 0.94, 0.24, 0.97, PALETTE.door, 1)
    strip(0.76, 0.97, 0.85, 0.94, PALETTE.door, 1)
    if (barrel.lying) {
      for (const t of [0, 1]) {
        tri(positions, colors, at(i, t, 0), at(i, t, 0.86), at(i + 1, t, 0.86), PALETTE.endGrain, 1, [t * 2 - 1, 0, 0])
      }
    }
  }
  if (barrel.lying) return
  const top = bottom + height
  pushRingBand(positions, colors, x, z, radius * 0.72, radius * 0.86, top, sides, PALETTE.endGrain)
  const fill = barrel.top === 'water' ? PALETTE.water : barrel.top === 'lid' ? PALETTE.woodLight : PALETTE.endGrain
  pushDisc(positions, colors, x, z, radius * 0.81, sides, top - 0.004, fill)
}
