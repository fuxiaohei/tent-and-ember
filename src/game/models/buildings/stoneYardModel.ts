import { BASE_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushLog, pushSlab } from '@src/game/models/kit/primitives'
import { TAU, cross, normalize, polarPoint, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildFlagGeometry, pushFlagpoleCap } from '@src/game/models/parts/flagModel'
import type { FinishedBuilding } from '@src/game/models/types'
import { finishQuarry, pushChip, pushHewnBlock, quarryYard, stoneFrame } from './quarryModel'
import { FENCE_TONE, STONE as S, TREES } from './quarryStyle'
import { YARD_FENCE } from './timberCampStyle'
import {
  BLOCKS, CABLE, DEBRIS, GANTRY, LOAD, PENNANT, PIT, PIT_TREES, RAMP, SPLIT, STACK,
  STONE_YARD_TENT as FABRIC, YARD_GROUND,
} from './stoneYardStyle'

export function pushYardPatch(p: number[], c: number[], i: number): void {
  const { x, z, radius } = YARD_GROUND[i]!
  pushDisc(p, c, x, z, radius, 12, PATCH_Y + i * 0.0001, C.dirt, 1, i + 6)
}

/** 地面不挖洞：坑底贴地，朝内的石壁和两级台阶从坑底抬到坑沿。 */
export function pushPitLayer(p: number[], c: number[], layer: number): void {
  const { x, z, radius } = PIT
  if (layer === 0) {
    pushDisc(p, c, x, z, radius, 14, PATCH_Y + 0.001, S.iron)
    return
  }
  const outer = layer === 1
  const base = outer ? BASE_Y + 0.052 : PATCH_Y + 0.002
  const top = BASE_Y + (outer ? 0.091 : 0.052)
  const r = radius * (outer ? 1 : 0.77)
  const at = (i: number, scale: number, y: number) => polarPoint(x, z,
    radius * scale * (0.96 + 0.08 * wobble(i % 14, 17)), i * TAU / 14, y)
  for (let i = 0; i < 14; i++) {
    const a = (i + 0.5) * TAU / 14
    const inner = outer ? 0.79 : 0.51
    const u = Math.cos(a), v = Math.sin(a)
    quadSide(p, c, at(i, inner - 0.04, base), at(i + 1, inner - 0.04, base),
      at(i + 1, inner, top), at(i, inner, top), outer ? S.root : S.iron, 1, [-u, 0, -v])
    quadSide(p, c, at(i, inner, top), at(i + 1, inner, top), at(i + 1, r / radius, top), at(i, r / radius, top),
      outer ? S.face : S.shade, 0.88 + wobble(i, 7) * 0.2, [0, 1, 0])
    if (outer) quadSide(p, c, at(i, 1.07, PATCH_Y), at(i + 1, 1.07, PATCH_Y), at(i + 1, 1, top), at(i, 1, top), S.root, 1, [u, 0, v])
  }
}

export const RIM_ANGLES = [-2.83, -2.36, -1.94, -1.53, -1.02, -0.58, 0.04, 0.46, 0.89, 1.83, 2.38]
export function pushPitRim(p: number[], c: number[], i: number): void {
  const angle = RIM_ANGLES[i]!
  const [x, , z] = polarPoint(PIT.x, PIT.z, PIT.radius * 0.951, angle, 0)
  pushHewnBlock(p, c, { x, z, y: 0.049, h: 0.057 + 0.038 * wobble(i, 12), w: 0.116, d: 0.084, yaw: angle + Math.PI / 2 }, i)
}

export function pushRamp(p: number[], c: number[]): void {
  const at = stoneFrame(RAMP)
  const half = RAMP.length / 2
  const a = at(-half, RAMP.low, 0)
  const b = at(half, RAMP.high, 0)
  const along = normalize([b[0] - a[0], b[1] - a[1], b[2] - a[2]])
  const across: [number, number, number] = [-Math.sin(RAMP.yaw), 0, Math.cos(RAMP.yaw)]
  const up = normalize(cross(across, along))
  const w = RAMP.width / 2, t = 0.013
  const corner = (center: Vec3, side: number, level: number): Vec3 => [
    center[0] + across[0] * side + up[0] * level,
    center[1] + up[1] * level,
    center[2] + across[2] * side + up[2] * level,
  ]
  const face = (q0: Vec3, q1: Vec3, q2: Vec3, q3: Vec3, color: typeof C.wood, hint: Vec3) =>
    quadSide(p, c, q0, q1, q2, q3, color, 1, hint)
  const top = [-w, w].map(s => [corner(a, s, t), corner(b, s, t)] as const)
  face(top[0]![0], top[0]![1], top[1]![1], top[1]![0], C.woodLight, up)
  const under = [-w, w].map(s => [corner(a, s, -t), corner(b, s, -t)] as const)
  face(under[1]![0], under[1]![1], under[0]![1], under[0]![0], C.bark, [-up[0], -up[1], -up[2]])
  for (const [i, side] of [-1, 1].entries()) {
    const upper = i === 0 ? top[0]! : top[1]!
    const lower = i === 0 ? under[0]! : under[1]!
    const hint: Vec3 = [across[0] * side, 0, across[2] * side]
    if (side > 0) face(lower[0], lower[1], upper[1], upper[0], C.wood, hint)
    else face(upper[0], upper[1], lower[1], lower[0], C.wood, hint)
  }
  face(top[0]![0], top[1]![0], under[1]![0], under[0]![0], C.wood, [-along[0], -along[1], -along[2]])
  face(top[1]![1], top[0]![1], under[0]![1], under[1]![1], C.endGrain, along)
  for (const f of [0.18, 0.5, 0.82]) {
    const center = a.map((value, axis) => value + (b[axis]! - value) * f + up[axis] * (t + 0.004))
    pushBeam(p, c,
      [center[0]! - across[0] * (w + 0.006), center[1]!, center[2]! - across[2] * (w + 0.006)],
      [center[0]! + across[0] * (w + 0.006), center[1]!, center[2]! + across[2] * (w + 0.006)],
      0.011, C.woodDark, 5)
  }
}

const rig = stoneFrame(PIT)
const { half, beam, spread } = GANTRY
export function pushGantryLeg(p: number[], c: number[], side: number): void {
  const u = side * half
  for (const v of [-spread, spread]) {
    pushLog(p, c, rig(u, 0, v), rig(u, beam, 0), 0.045, 7, C.wood, false)
    pushBeam(p, c, rig(u, 0.056, v * (1 - 0.056 / beam)), rig(u, 0.122, v * (1 - 0.122 / beam)), 0.05, FABRIC.band, 7)
  }
  pushSlab(p, c, rig(u, 0.24, 0), [0.073, 0.067, 0.389], PIT.yaw, C.bark)
  pushBeam(p, c, rig(u, 0.58, 0), rig(u * 0.5, beam, 0), 0.033, C.woodLight, 6)
  pushBeam(p, c, rig(u, 0.69, -0.089), rig(u, 0.69, 0.089), 0.022, C.woodDark, 7, C.pennant)
}

export function pushGantryBeam(p: number[], c: number[]): void {
  pushLog(p, c, rig(-0.55, beam, 0), rig(0.55, beam, 0), 0.067, 9, C.woodDark)
  for (const side of [-1, 1]) {
    const band = (u: number) => rig(side * u, beam, 0)
    pushBeam(p, c, band(0.355), band(0.509), 0.075, FABRIC.band, 9)
    for (const u of [0.358, 0.475]) pushBeam(p, c, band(u), band(u + 0.026), 0.079, FABRIC.trim, 9)
  }
}

export function pushPulley(p: number[], c: number[]): void {
  const hub = (v: number) => rig(0, CABLE.top - BASE_Y, v)
  for (const v of [-0.053, 0.053]) pushSlab(p, c, rig(0, beam - 0.026, v), [0.088, 0.18, 0.021], PIT.yaw, S.iron)
  pushBeam(p, c, hub(-0.047), hub(0.047), 0.094, C.pennant, 12, C.pennantLight)
  pushBeam(p, c, hub(-0.071), hub(0.071), 0.045, C.woodDark, 9, C.flag)
  pushBeam(p, c, hub(-0.076), hub(0.076), 0.019, C.pennant, 7, C.trim)
}

export function pushCable(p: number[], c: number[]): void {
  pushBeam(p, c, rig(0, CABLE.bottom - BASE_Y, 0), rig(0, CABLE.top - BASE_Y, 0), 0.015, C.woodDark, 7)
}

export function pushLoad(p: number[], c: number[]): void {
  pushHewnBlock(p, c, LOAD, 0)
  const { y, d, h } = LOAD
  const knot = rig(0, CABLE.bottom - BASE_Y, 0)
  for (const u of [-0.084, 0.084]) {
    pushSlab(p, c, rig(u, y, 0), [0.036, 0.022, d + 0.022], PIT.yaw, C.woodDark)
    for (const v of [-d / 2, d / 2]) {
      const corner = rig(u, y + h, v)
      pushSlab(p, c, rig(u, y + h / 2, v), [0.039, h + 0.008, 0.02], PIT.yaw, C.band)
      pushBeam(p, c, corner, knot, 0.011, C.woodDark, 6)
    }
  }
  pushBeam(p, c, rig(0, CABLE.bottom - BASE_Y - 0.04, 0), knot, 0.032, C.pennant, 8, C.pennantLight)
}

export function pushSignalPost(p: number[], c: number[]): void {
  pushBeam(p, c, rig(half, beam, 0), rig(half, PENNANT.height, 0), 0.02, C.woodDark, 7)
  pushFlagpoleCap(p, c, PENNANT)
}
export const yardFlag = () => buildFlagGeometry(PENNANT, C.flag, C.flagLight)

const table = stoneFrame(SPLIT)
export function pushSplitBase(p: number[], c: number[]): void {
  pushHewnBlock(p, c, SPLIT, 1)
  for (const u of [-0.127, 0.127]) {
    pushSlab(p, c, table(u, 0.063, 0), [0.043, 0.081, SPLIT.d + 0.014], SPLIT.yaw, C.bark)
    pushBeam(p, c, table(u, 0.064, -0.133), table(u, 0.064, 0.133), 0.014, S.iron, 6, C.pennantLight)
  }
}
export function pushSplitHammer(p: number[], c: number[]): void {
  const y = SPLIT.h + 0.047
  pushBeam(p, c, table(-0.126, y, 0.052), table(0.221, y, 0.052), 0.022, C.woodLight, 7, C.endGrain)
  pushBeam(p, c, table(0.108, y, 0.052), table(0.209, y, 0.052), 0.027, C.flag, 7)
  pushSlab(p, c, table(-0.089, y, 0.052), [0.092, 0.094, 0.2], SPLIT.yaw, S.iron)
  for (const v of [-0.044, 0.148]) pushSlab(p, c, table(-0.089, y, v), [0.087, 0.088, 0.02], SPLIT.yaw, S.cut)
}
export function pushSplitWedges(p: number[], c: number[]): void {
  for (const u of [-0.011, 0.056, 0.119]) {
    pushSlab(p, c, table(u, SPLIT.h + 0.046, -0.055), [0.033, 0.112, 0.033], SPLIT.yaw, S.iron, -0.13)
    pushSlab(p, c, table(u, SPLIT.h + 0.099, -0.062), [0.048, 0.022, 0.048], SPLIT.yaw, C.pennantLight)
  }
}

export const YARD_SHADOW = {
  ramp: { ...RAMP, radius: 0.308 }, stack: { ...STACK, radius: 0.475 }, split: { ...SPLIT, radius: 0.42 },
}
export const LEG_SHADOWS = [-half, half].map(u => {
  const [x, , z] = rig(u, 0, 0)
  return { x, z, radius: 0.357 }
})

export function buildStoneYardGeometry(): FinishedBuilding {
  const yard = quarryYard(FABRIC)
  const { p, c, shadow } = yard
  pushFenceLine(p, c, YARD_FENCE, undefined, FENCE_TONE)
  YARD_GROUND.forEach((_, i) => pushYardPatch(p, c, i))
  for (let layer = 0; layer < 3; layer++) pushPitLayer(p, c, layer)
  RIM_ANGLES.forEach((_, i) => pushPitRim(p, c, i))
  pushRamp(p, c)
  for (const side of [-1, 1]) pushGantryLeg(p, c, side)
  pushGantryBeam(p, c)
  pushPulley(p, c)
  pushCable(p, c)
  pushLoad(p, c)
  pushSignalPost(p, c)
  pushSplitBase(p, c)
  pushSplitHammer(p, c)
  pushSplitWedges(p, c)
  BLOCKS.forEach((block, i) => pushHewnBlock(p, c, block, i))
  DEBRIS.forEach((chip, i) => pushChip(p, c, chip, i))
  pushSoftShadow(shadow, [...Object.values(YARD_SHADOW), ...LEG_SHADOWS])
  return { parts: finishQuarry('stone-yard', yard), flags: [yardFlag()], trees: [...TREES, ...PIT_TREES] }
}
