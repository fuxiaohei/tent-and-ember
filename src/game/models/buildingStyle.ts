/**
 * 基础营地与帐篷共用的工艺：配色、假光照、几何零件。
 *
 * 奶白帆布 + 暖棕木 + 麻绳的配色、削细的杆子、削圆的桩头、
 * 按三角形法线烘进顶点色的假光照 —— 营地与树 / 石头看上去才是一套画风。
 *
 * 营地**自己的**布局（帐篷多大、围栏多宽、火堆在哪）放在 `campStyle.ts`；
 * 这里只放真正共用的部分。
 */
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three/webgpu'
import { SHADOW_LAYER_Y } from '@src/game/models/layers'

export type Vec3 = readonly [number, number, number]

export const TAU = Math.PI * 2

/** 假光照的定向光（与树 / 石头同一束，已归一化） */
const MODEL_LIGHT = new Vector3(-0.45, 0.85, -0.3).normalize()
/** 建筑比树石都亮：环境光高一点、直射弱一点，帆布才不会一半发黑 */
const AMBIENT = 0.74
const DIFFUSE = 0.36

/**
 * 建筑配色：帆布奶白 + 暖棕木 + 麻绳，赤陶色只作一处点缀。
 * 点缀色（赤陶）别到处撒 —— 一座建筑一处才显得是特意挑过的。
 */
export const PALETTE = {
  canvas: new Color('#efdfbe'),
  canvasShade: new Color('#dcc79c'),
  canvasDeep: new Color('#c1a678'),
  band: new Color('#c07a5c'),
  trim: new Color('#f7eeda'),
  door: new Color('#5b4636'),
  wood: new Color('#a97c50'),
  woodLight: new Color('#c79a68'),
  woodDark: new Color('#7b5533'),
  bark: new Color('#8b6440'),
  endGrain: new Color('#d9b98a'),
  stone: new Color('#a9a396'),
  stoneDark: new Color('#867f74'),
  /** 劈开的石肉：刚断开的新鲜切面，比石皮浅两档 —— 「劈开 / 没劈开」就靠它分 */
  stoneCut: new Color('#d3c8ad'),
  dirt: new Color('#c8b58d'),
  ash: new Color('#7d7466'),
  flame: new Color('#ff7a33'),
  flameLight: new Color('#ffd06b'),
  flag: new Color('#b8563c'),
  flagLight: new Color('#cc6d50'),
  rope: new Color('#8a7350'),
  /** 桶里那点水：比湖面深两档，木桶边上才读得出是水 */
  water: new Color('#7aa8b4'),
} as const

/** 阴影颜色与透明度：比树影略深、略暖（建筑压着一片踩实的土） */
export const BUILDING_SHADOW_COLOR = '#4a4234'
export const BUILDING_SHADOW_OPACITY = 0.16

/** 所有立件的落地高度：压在格子面片之上一点，避开 z-fighting */
export const BASE_Y = 0.02
/** 泥地 / 灰烬这类贴地件的层高（低于阴影 0.006、网格线 0.01） */
export const PATCH_Y = 0.004

/** 火光洒在地上那一片光池的颜色 */
export const GLOW_TINT = new Color('#ffa150')
/** 光池压在网格线之上，才像照亮了地面 */
export const GLOW_Y = 0.012

/**
 * 局部坐标 → 世界坐标（绕 y 轴转 yaw）。
 * 每件主体都在自己的局部坐标里画，最后转到它占的那块地上。
 */
export function localFrame(
  x: number,
  z: number,
  yaw: number,
): (lx: number, lz: number) => [number, number] {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return (lx: number, lz: number): [number, number] => [
    x + lx * cos - lz * sin,
    z + lx * sin + lz * cos,
  ]
}

export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

export const normalize = (v: Vec3): Vec3 => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / length, v[1] / length, v[2] / length]
}

/** 极坐标上的一点（以格心为原点）：环上的构件都从这儿取点，省得每处再写一遍 cos/sin */
export function polarPoint(cx: number, cz: number, radius: number, angle: number, y: number): Vec3 {
  return [cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius]
}

/** 一枚确定性抖动的随机数（几何要可复现，不用 Math.random） */
export function wobble(index: number, seed: number): number {
  const value = Math.sin(index * 12.9898 + seed * 78.233) * 43758.5453
  return value - Math.floor(value)
}

/**
 * 一个三角形：按法线算明暗，`hint` 给出外法线朝向，省得每个面都抠绕序。
 * `unlit` 跳过假光照，火焰这类自发光件用。
 */
export function tri(
  positions: number[],
  colors: number[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  base: Color,
  bias = 1,
  hint?: Vec3,
  unlit = false,
): void {
  const e1x = b[0] - a[0]
  const e1y = b[1] - a[1]
  const e1z = b[2] - a[2]
  const e2x = c[0] - a[0]
  const e2y = c[1] - a[1]
  const e2z = c[2] - a[2]
  let nx = e1y * e2z - e1z * e2y
  let ny = e1z * e2x - e1x * e2z
  let nz = e1x * e2y - e1y * e2x
  const length = Math.hypot(nx, ny, nz) || 1
  nx /= length
  ny /= length
  nz /= length
  if (hint !== undefined && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
    nx = -nx
    ny = -ny
    nz = -nz
  }
  const light = Math.max(0, nx * MODEL_LIGHT.x + ny * MODEL_LIGHT.y + nz * MODEL_LIGHT.z)
  const shade = unlit ? bias : (AMBIENT + DIFFUSE * light) * bias
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
  for (let vertex = 0; vertex < 3; vertex++) {
    colors.push(base.r * shade, base.g * shade, base.b * shade)
  }
}

/** 一条从底边到顶边的四边形（底边 b0→b1、顶边 t0→t1），柱身与锥身的斜侧面都走它 */
export function quadSide(
  positions: number[],
  colors: number[],
  b0: Vec3,
  b1: Vec3,
  t1: Vec3,
  t0: Vec3,
  base: Color,
  bias: number,
  hint: Vec3,
  unlit = false,
): void {
  tri(positions, colors, b0, t0, t1, base, bias, hint, unlit)
  tri(positions, colors, b0, t1, b1, base, bias, hint, unlit)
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
 * 端头的年轮是「这是木头不是石头」的唯一记号。
 */
export function pushLog(
  positions: number[],
  colors: number[],
  from: Vec3,
  to: Vec3,
  radius: number,
  sides = 8,
  bark: Color = PALETTE.bark,
): void {
  pushBeam(positions, colors, from, to, radius, bark, sides, PALETTE.endGrain)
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
 * 木围栏：两段短栏，不围成一圈。
 *
 * 营地只把左右两侧拦起来（正面与背面留空）—— 栏不是城墙，是「这儿有人住了」；
 * 贴近格边摆，圈里剩下的地还大半是空的，家当才摆得开。
 * 每段两头那两根桩高一点，标出栏到哪儿为止。
 */
export interface FenceSection {
  /** 这一段的起与止（度，0 = +x、90 = +z）；`to` 可以比 `from` 小 */
  readonly from: number
  readonly to: number
  readonly posts: number
}

export interface FenceShape {
  readonly radius: number
  readonly height: number
  readonly sections: readonly FenceSection[]
}

/** 围栏上的一根桩：位置与高度（每段头尾那两根高一点，标出栏到哪儿为止） */
interface FencePost {
  readonly x: number
  readonly z: number
  readonly height: number
}

/** 桩位按段摊平成一个列表：建造态就照这个顺序一根根插下去 */
function fencePosts(shape: FenceShape): FencePost[] {
  const posts: FencePost[] = []
  for (const section of shape.sections) {
    const from = (section.from * Math.PI) / 180
    const span = ((section.to - section.from) * Math.PI) / 180
    for (let step = 0; step < section.posts; step++) {
      const t = section.posts === 1 ? 0 : step / (section.posts - 1)
      const angle = from + span * t
      const end = step === 0 || step === section.posts - 1
      posts.push({
        x: Math.cos(angle) * shape.radius,
        z: Math.sin(angle) * shape.radius,
        height: shape.height + (wobble(posts.length, 3) - 0.5) * 0.024 + (end ? 0.05 : 0),
      })
    }
  }
  return posts
}

/** 段内相邻两根桩之间才拉杆：两段交界那道空着（那就是开口） */
function fenceRailPairs(shape: FenceShape): readonly (readonly [number, number])[] {
  const pairs: (readonly [number, number])[] = []
  let start = 0
  for (const section of shape.sections) {
    for (let step = 0; step < section.posts - 1; step++) pairs.push([start + step, start + step + 1])
    start += section.posts
  }
  return pairs
}

/** 一根削过的矮桩：不是工厂出来的直杆，是一根削圆了头、歪歪插进土里的桩 */
function pushFencePost(
  positions: number[],
  colors: number[],
  post: FencePost,
  index: number,
): void {
  const lean = (wobble(index, 9) - 0.5) * 0.02
  pushBeam(
    positions,
    colors,
    [post.x, BASE_Y * 0.6, post.z],
    [post.x + lean, post.height + BASE_Y, post.z - lean],
    0.016,
    index % 2 === 0 ? PALETTE.wood : PALETTE.woodLight,
    6,
    PALETTE.endGrain,
  )
  // 桩顶削成一个小圆头
  pushCone(
    positions,
    colors,
    post.x + lean,
    post.z - lean,
    0.019,
    post.height + BASE_Y - 0.002,
    0.022,
    6,
    PALETTE.woodLight,
  )
}

/** 围栏的两道横杆：高度、颜色，以及施工态最多先上几段 */
const FENCE_RAILS = [
  { y: 0.125, color: PALETTE.woodLight, siteMax: 5 },
  { y: 0.058, color: PALETTE.wood, siteMax: 3 },
] as const

/** 两根桩之间的一道横杆 */
function pushFenceRail(
  positions: number[],
  colors: number[],
  from: FencePost,
  to: FencePost,
  y: number,
  color: Color,
): void {
  pushBeam(
    positions,
    colors,
    [from.x, BASE_Y + y, from.z],
    [to.x, BASE_Y + y, to.z],
    0.011,
    color,
    6,
  )
}

export function pushFence(positions: number[], colors: number[], shape: FenceShape): void {
  const posts = fencePosts(shape)
  posts.forEach((post, index) => pushFencePost(positions, colors, post, index))
  for (const [from, to] of fenceRailPairs(shape)) {
    for (const rail of FENCE_RAILS) {
      pushFenceRail(positions, colors, posts[from]!, posts[to]!, rail.y, rail.color)
    }
  }
}

/** 木围栏施工到一半：插了一半的桩 + 上了一部分的横杆 + 还没上架的横杆斜靠在桩边 */
export function pushFenceSite(
  positions: number[],
  colors: number[],
  shape: FenceShape,
  built: number,
): void {
  // 已经插好的桩：按段顺序连续一段（头尾那两根高桩也在里头）
  const posts = fencePosts(shape)
  for (let index = 0; index < built; index++) {
    pushFencePost(positions, colors, posts[index]!, index)
  }

  // 横杆只上了一部分：只连插好的桩，最多上到上面那道五段、下面那道三段
  const pairs = fenceRailPairs(shape)
  for (const rail of FENCE_RAILS) {
    let done = 0
    for (const [from, to] of pairs) {
      if (done >= rail.siteMax) break
      if (to >= built) continue
      pushFenceRail(positions, colors, posts[from]!, posts[to]!, rail.y, rail.color)
      done++
    }
  }

  // 还没上架的两根横杆：平放在插好的最后一根桩边，脚下一块石头压着
  const last = posts[built - 1]!
  for (let index = 0; index < 2; index++) {
    const offset = (index - 0.5) * 0.05
    pushBeam(
      positions,
      colors,
      [last.x + 0.17 + offset, BASE_Y * 0.7, last.z + 0.05 + offset],
      [last.x + 0.03 + offset, BASE_Y + 0.07, last.z - 0.03 + offset],
      0.011,
      index % 2 === 0 ? PALETTE.wood : PALETTE.woodLight,
      8,
      PALETTE.endGrain,
    )
  }
  pushPebble(positions, colors, last.x + 0.21, last.z + 0.08, 0.045, 0.04, PALETTE.stone, PATCH_Y + 0.002)
}

/**
 * 贴地的一片软阴影：几块由浅到深的圆盘叠出来 —— 每座建筑自己说哪几块地有影子。
 * `radius` 是这块影子的相对大小（1 是标准大小）。
 */
export function pushSoftShadow(
  positions: number[],
  discs: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
): void {
  for (const disc of discs) {
    for (const scale of [1, 0.62]) {
      const radius = 0.46 * disc.radius * scale
      const segments = 8
      for (let index = 0; index < segments; index++) {
        const a0 = (index / segments) * TAU
        const a1 = ((index + 1) / segments) * TAU
        positions.push(disc.x, SHADOW_LAYER_Y, disc.z)
        positions.push(disc.x + Math.cos(a1) * radius, SHADOW_LAYER_Y, disc.z + Math.sin(a1) * radius)
        positions.push(disc.x + Math.cos(a0) * radius, SHADOW_LAYER_Y, disc.z + Math.sin(a0) * radius)
      }
    }
  }
}

/** 一份几何：顶点色一起塞进来，材质只管 `attribute('color')` */
/** 一段吃风的顶点：柔度 0 钉死、1 摆最开；给函数就按顶点高度现算 */
export interface SwayRange {
  readonly start: number
  readonly end: number
  readonly flex: number | ((y: number) => number)
}

/**
 * 把顶点数组包成几何。`sway` 是吃风的那几段顶点，给了才写 `flagFlex` 属性 ——
 * 其余顶点柔度 0，钉死在原地。没给就是纯静态几何（阴影、火焰这些不摆）；
 * 传空数组则写一串 0：建造态还没挂布，但要跟建成态共用同一份风摆材质。
 */
export function buildingGeometryOf(
  positions: number[],
  colors: number[],
  name: string,
  sway?: readonly SwayRange[],
): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  if (colors.length > 0) {
    // 光池带逐顶点透明度，颜色是四元组；其余几何仍是三元组
    const itemSize = colors.length / (positions.length / 3)
    geometry.setAttribute('color', new Float32BufferAttribute(colors, itemSize))
  }
  if (sway) {
    const flex = new Float32Array(positions.length / 3)
    for (const range of sway) {
      if (typeof range.flex === 'number') {
        flex.fill(range.flex, range.start, range.end)
        continue
      }
      for (let index = range.start; index < range.end; index++) {
        flex[index] = range.flex(positions[index * 3 + 1]!)
      }
    }
    geometry.setAttribute('flagFlex', new Float32BufferAttribute(flex, 1))
  }
  geometry.name = name
  return geometry
}
