import { BASE_Y, GLOW_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { buildingGeometryOf, localFrame, polarPoint, TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { cap, pushBarrel, pushPebble, pushSlab, wrap } from '@src/game/models/kit/primitives'
import { quadSide, tri } from '@src/game/models/kit/light'
import { CLAY_COLORS, CLAY_WET } from '@src/game/models/nature/depositModel'
import { pushLogStack } from '@src/game/models/parts/lumberWood'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { buildSmokeColumn } from '@src/game/models/parts/smokeModel'
import type { FinishedBuilding } from '@src/game/models/types'
import { tradeYardParts } from './tradeYard'
import { GLAZE, pushRawBrick } from './clayYard'
import { BARREL, BRICK as B, COURSES, KILN as K, LOGS, MUD, RAW_ROWS, STACK, TRAY, YARD } from './brickKilnStyle'

const ring = (y: number, r: number) => Array.from({ length: 10 }, (_, i) =>
  polarPoint(K.x, K.z, r, TAU * i / 10, BASE_Y + y))
const MOUTH = { depth: K.radius + 0.016, spring: 0.162, radius: 0.132 }
const BORE = 0.24
const THROAT = 0.086
const NECK_Y = 0.643
const place = localFrame(K.x, K.z, K.yaw)
const at = (u: number, y: number, v: number): Vec3 => {
  const [x, z] = place(u, v)
  return [x, BASE_Y + y, z]
}

/** 内外弧都截在拱门两侧，端面沿窑口进深收边。 */
export function pushKilnCourse(p: number[], c: number[], row: number) {
  const h = K.shoulder / 3, y = h * row
  const section = (slot: number) => {
    const arc = (r: number, level: number, index = slot) => {
      const start = Math.asin(MOUTH.radius / r)
      const angle = start + (TAU - 2 * start) * index / 10
      return at(r * Math.sin(angle), y + level * h, r * Math.cos(angle))
    }
    // 三层内壁共用十条直边。错缝层多出的一道接缝只平分第一条边。
    const inner = (level: number): Vec3 => {
      if (slot !== 0.5) return arc(BORE, level, Math.floor(slot))
      const a = arc(BORE, level, 0), b = arc(BORE, level, 1)
      return [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2]
    }
    return {
      foot: arc(K.radius, 0), edge: arc(K.radius, 0.91), rim: arc(K.radius - 0.015, 1),
      inside: inner(1), base: inner(0),
    }
  }
  if (row === 0) cap(p, c, ring(0, BORE + 0.015), at(0, 0, 0), B.soot)
  const stagger = row % 2
  let a = section(0)
  for (let i = 0; i < 10 + stagger; i++) {
    const b = section(Math.min(10, i + 1 - stagger / 2))
    const normal: Vec3 = [a.foot[0] + b.foot[0] - 2 * K.x, 0, a.foot[2] + b.foot[2] - 2 * K.z]
    const color = (i + row * 2) % 3 === 0 ? B.light : B.body
    quadSide(p, c, a.foot, b.foot, b.edge, a.edge, color, 1, normal)
    quadSide(p, c, a.edge, b.edge, b.rim, a.rim, color, 1.1, [0, 1, 0])
    quadSide(p, c, a.rim, b.rim, b.inside, a.inside, i % 2 ? B.light : B.archShade, 1, [0, 1, 0])
    quadSide(p, c, a.base, b.base, b.inside, a.inside, row === 0 ? B.soot : B.foot,
      0.6 + row * 0.16, [-normal[0], 0, -normal[2]])
    a = b
  }
  for (const t of [0, 10]) {
    const end = section(t), side = t === 0 ? -1 : 1
    const normal: Vec3 = [side * Math.cos(K.yaw), 0, side * Math.sin(K.yaw)]
    quadSide(p, c, end.base, end.foot, end.rim, end.inside, B.joint, 1, normal)
    tri(p, c, end.foot, end.edge, end.rim, B.joint, 1, normal)
  }
}

function pushRim(p: number[], c: number[], outer: Vec3[], inner: Vec3[]) {
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length
    quadSide(p, c, outer[i]!, outer[j]!, inner[j]!, inner[i]!, B.arch, 1, [0, 1, 0])
  }
}

export function pushKilnDome(p: number[], c: number[]) {
  const shoulder = ring(K.shoulder, K.radius + 0.009), belt = ring(0.42, K.radius + 0.009)
  const belly = ring(0.506, 0.309), crown = ring(0.59, 0.238), neck = ring(NECK_Y, 0.123)
  wrap(p, c, shoulder, belt, B.arch)
  wrap(p, c, belt, belly, B.body)
  wrap(p, c, belly, crown, B.light)
  wrap(p, c, crown, neck, B.archShade)
  const throat = ring(NECK_Y, THROAT)
  pushRim(p, c, neck, throat)
  wrap(p, c, ring(K.shoulder, BORE).reverse(), throat.reverse(), B.soot)
}

export function pushKilnFlue(p: number[], c: number[]) {
  const foot = ring(NECK_Y - 0.006, 0.138), collar = ring(0.675, 0.126), neck = ring(K.top - 0.068, 0.099)
  const rim = ring(K.top - 0.055, 0.134), lip = ring(K.top, 0.134), inside = ring(K.top, THROAT)
  wrap(p, c, foot, collar, B.joint)
  wrap(p, c, collar, neck, B.body)
  wrap(p, c, neck, rim, B.arch)
  wrap(p, c, rim, lip, GLAZE)
  pushRim(p, c, lip, inside)
  wrap(p, c, ring(NECK_Y, THROAT).reverse(), inside.reverse(), B.soot)
}

export function pushKilnMouth(p: number[], c: number[]) {
  const { depth, spring, radius } = MOUTH
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) pushSlab(p, c, at(side * (radius + 0.035), spring * (0.25 + 0.5 * i), depth - 0.024),
      [0.077, spring / 2 - 0.003, 0.14], K.yaw, i === 0 ? B.archShade : B.arch)
  }
  pushSlab(p, c, at(0, 0.017, depth - 0.021), [0.43, 0.04, 0.283], K.yaw, B.foot)
}

/** 拱券从两脚向上合龙，中间一枚金色拱心砖。 */
export function pushArchBrick(p: number[], c: number[], i: number) {
  const { depth, spring, radius } = MOUTH
  const angle = (i + 0.5) * Math.PI / 7
  const front: Vec3 = [-Math.sin(K.yaw), 0, Math.cos(K.yaw)]
  const point = (n: number, r: number, v: number) => at(Math.cos(n * Math.PI / 7) * r, spring + Math.sin(n * Math.PI / 7) * r, v)
  if (i === 3) {
    const crown = spring + radius
    pushSlab(p, c, at(0, (K.shoulder + crown) / 2, 0.252), [radius * 2, K.shoulder - crown, 0.118], K.yaw, B.body)
  }
  const outer = i === 3 ? 0.223 : 0.202
  const face = (v: number) => [point(i, radius, v), point(i, outer, v), point(i + 1, outer, v), point(i + 1, radius, v)] as const
  const a = face(depth + (i === 3 ? 0.067 : 0.048)), b = face(0.193)
  const color = i === 3 ? C.pennant : i % 2 ? B.archShade : B.arch
  quadSide(p, c, ...a, color, 1.1, front)
  const normal: Vec3 = [Math.cos(angle) * Math.cos(K.yaw), Math.sin(angle), Math.cos(angle) * Math.sin(K.yaw)]
  quadSide(p, c, a[1], a[2], b[2], b[1], color, 1, normal)
  quadSide(p, c, a[0], a[3], b[3], b[0], B.foot, 1, [-normal[0], -normal[1], -normal[2]])
  if (i === 3) for (const j of [0, 2]) quadSide(p, c, a[j]!, a[j + 1]!, b[j + 1]!, b[j]!, C.pennant, 1, [j - 1, 0, 0])
}

export function pushKilnEmbers(p: number[], c: number[]) {
  for (const i of [-1, 0, 1]) {
    const [x, z] = place(i * 0.068, MOUTH.depth + 0.055)
    pushPebble(p, c, x, z, 0.044, 0.038, i === 0 ? C.flameLight : C.flame, BASE_Y + 0.035)
  }
}

export function kilnFire(name: string) {
  const [x, z] = place(0, MOUTH.depth + 0.045)
  const flame: number[] = [], heights: number[] = [], cores: number[] = []
  pushFlame(flame, heights, cores)
  const glow: number[] = [], tint: number[] = []
  pushGlow(glow, tint, x, z, 0.291, GLOW_Y)
  return {
    flame: flameGeometryOf(flame, heights, cores, `${name}-flame`), flameAt: { x, y: BASE_Y + 0.052, z },
    glow: buildingGeometryOf(glow, tint, `${name}-glow`),
  }
}

export const FIRED = COURSES.flatMap((count, row) => Array.from({ length: count }, (_, i) => {
  const [x, z] = localFrame(STACK.x, STACK.z, STACK.yaw)((i - (count - 1) / 2) * 0.128 + (row % 2 ? 0.026 : -0.026), 0)
  return { center: [x, BASE_Y + (row + 0.5) * 0.068, z] as Vec3, color: [B.body, B.light, B.joint][(i + row) % 3]! }
}))
export function pushStackBrick(p: number[], c: number[], i: number) {
  const brick = FIRED[i]!
  pushSlab(p, c, brick.center, [0.121, 0.068, 0.163], STACK.yaw, brick.color)
}
export function pushTray(p: number[], c: number[]) {
  for (const offset of RAW_ROWS) {
    const [x, z] = localFrame(TRAY.x, TRAY.z, TRAY.yaw)(0, offset)
    pushSlab(p, c, [x, BASE_Y + TRAY.height / 2, z], [0.404, TRAY.height, 0.109], TRAY.yaw, C.woodDark)
  }
}
export function pushRawRow(p: number[], c: number[], offset: number) {
  for (let i = 0; i < 3; i++) pushRawBrick(p, c, TRAY, TRAY.height, i, offset)
}
export function pushMudHeap(p: number[], c: number[]) {
  pushPebble(p, c, MUD.x, MUD.z, 0.095, 0.093, CLAY_WET, BASE_Y)
  pushPebble(p, c, MUD.x - 0.084, MUD.z - 0.02, 0.064, 0.073, CLAY_COLORS[2]!, BASE_Y)
}
export function pushWaterBarrel(p: number[], c: number[]) {
  pushBarrel(p, c, BARREL)
}
export const BRICK_KILN_SHADOW = {
  tent: { ...YARD.tent, radius: 0.69 }, kiln: { ...K, radius: 0.756 },
  tray: { ...TRAY, radius: 0.393 }, stack: { ...STACK, radius: 0.412 }, logs: { ...LOGS, radius: 0.342 },
  barrel: { ...BARREL, radius: 0.217 }, mud: { ...MUD, radius: 0.238 },
}

export function buildBrickKilnGeometry(): FinishedBuilding {
  const { p, c, finish } = tradeYardParts(YARD, false)
  for (let i = 0; i < 3; i++) pushKilnCourse(p, c, i)
  pushKilnMouth(p, c)
  for (let i = 0; i < 7; i++) pushArchBrick(p, c, i)
  pushKilnDome(p, c)
  pushKilnFlue(p, c)
  pushKilnEmbers(p, c)
  pushMudHeap(p, c)
  pushWaterBarrel(p, c)
  pushTray(p, c)
  RAW_ROWS.forEach(offset => pushRawRow(p, c, offset))
  FIRED.forEach((_, i) => pushStackBrick(p, c, i))
  pushLogStack(p, c, LOGS)
  return {
    parts: { ...finish(Object.values(BRICK_KILN_SHADOW)), ...kilnFire(YARD.name),
      smoke: buildSmokeColumn({ x: K.x, y: BASE_Y + K.top, z: K.z }) },
    flags: [], trees: YARD.trees,
  }
}
