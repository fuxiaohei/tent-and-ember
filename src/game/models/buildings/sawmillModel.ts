import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushLog, pushSlab, pushStoneFoot } from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, TAU, type SwayRange, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide, tri } from '@src/game/models/kit/light'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { plankStackHeight, pushLogStack, pushPlankStack, pushStump } from '@src/game/models/parts/lumberWood'
import type { FinishedBuilding } from '@src/game/models/types'
import { FENCE_TONE } from './lumberCampStyle'
import {
  FENCE, LOOSE_LOG, LOG_SIGN, LOG_STACK, PLANK_STACK, SAW_TABLE, STUMPS, SAWMILL_TENT, TENT, TREES,
} from './sawmillStyle'

function frameOf({ x, z, yaw }: typeof SAW_TABLE) {
  const place = localFrame(x, z, yaw)
  return (u: number, y: number, v: number): Vec3 => {
    const [px, pz] = place(u, v)
    return [px, y, pz]
  }
}

const table = frameOf(SAW_TABLE)
const sign = frameOf(LOG_SIGN)
const deck = 0.247

export function pushSawTableBase(p: number[], c: number[]): void {
  const { yaw } = SAW_TABLE
  for (const side of [-1, 1]) {
    const x = side * 0.196
    for (const z of [-0.1, 0.1]) {
      pushBeam(p, c, table(x * 1.07, BASE_Y * 0.5, z * 1.2), table(x, deck - 0.034, z), 0.035, C.bark, 6)
    }
    pushSlab(p, c, table(x, 0.088, 0), [0.045, 0.042, 0.265], yaw, C.wood)
    pushSlab(p, c, table(x, deck - 0.06, 0), [0.053, 0.049, 0.321], yaw, C.woodDark)
    pushBeam(p, c, table(x, deck - 0.06, -0.166), table(x, deck - 0.06, 0.166), 0.016, C.wood, 6, C.pennantLight)
    // 两块厚板之间给锯片留缝。
    pushSlab(p, c, table(0, deck - 0.018, side * 0.089), [0.526, 0.036, 0.15], yaw, C.woodLight)
    pushSlab(p, c, table(0, deck - 0.066, side * 0.133), [0.39, 0.054, 0.031], yaw, SAWMILL_TENT.band)
  }
}

export function pushSawBlade(p: number[], c: number[]): void {
  const x = -0.039, y = deck + 0.085
  const axle = (z: number) => table(x, y, z)
  const teeth = 13
  pushBeam(p, c, axle(-0.011), axle(0.011), 0.125, C.fishDark, teeth, C.fishDark)
  const normal: Vec3 = [-Math.sin(SAW_TABLE.yaw), 0, Math.cos(SAW_TABLE.yaw)]
  const rim = (i: number, radius: number) => {
    const angle = TAU * i / teeth
    return table(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 0)
  }
  for (let i = 0; i < teeth; i++) {
    tri(p, c, rim(i, 0.119), rim(i + 0.79, 0.166), rim(i + 1, 0.119), C.snow, 1.38, normal)
  }
  pushBeam(p, c, axle(-0.015), axle(0.015), 0.093, C.fish, teeth, C.fish)
  pushBeam(p, c, axle(-0.024), axle(0.024), 0.049, C.woodDark, 10, C.pennantLight)
  pushBeam(p, c, axle(-0.031), axle(0.031), 0.022, C.woodDark, 6, C.door)
}

export function pushSawBoard(p: number[], c: number[]): void {
  pushSlab(p, c, table(0.176, deck + 0.014, 0.085), [0.344, 0.028, 0.137], SAW_TABLE.yaw, C.endGrain)
}

export function pushLogSignPost(p: number[], c: number[]): void {
  pushBeam(p, c, sign(0, BASE_Y * 0.6, 0), sign(0, LOG_SIGN.height, 0), 0.036, C.woodDark, 7, C.endGrain)
  pushStoneFoot(p, c, LOG_SIGN.x, LOG_SIGN.z, 0.092, 0.05, 4, 0.6)
}

export function pushLogSignLog(p: number[], c: number[]): void {
  const y = LOG_SIGN.height
  pushLog(p, c, sign(-0.157, y, 0), sign(0.157, y, 0), 0.063, 8)
  for (const side of [-1, 1]) {
    pushBeam(p, c, sign(side * 0.093, y, 0), sign(side * 0.118, y, 0), 0.069, C.pennant, 8)
  }
}

export function pushLogSignFlag(p: number[], c: number[]): SwayRange {
  const start = p.length / 3
  const top = LOG_SIGN.height - 0.015
  const at = (u: number, drop: number) => sign(u, top - drop, 0.053 + drop * 0.2)
  const normal: Vec3 = [-Math.sin(LOG_SIGN.yaw), 0, Math.cos(LOG_SIGN.yaw)]
  for (const side of [-1, 1]) {
    const edge = side * 0.103
    quadSide(p, c, at(edge, 0.161), at(0, 0.121), at(0, 0), at(edge, 0), C.flag, 1, normal)
    quadSide(p, c, at(edge, 0.19), at(0, 0.15), at(0, 0.121), at(edge, 0.161), C.pennantLight, 1, normal)
  }
  return { start, end: p.length / 3, flex: y => (top - y) / 0.19 }
}

export function pushPlankTies(p: number[], c: number[]): void {
  const at = frameOf(PLANK_STACK)
  const height = plankStackHeight(PLANK_STACK.layers)
  const edge = PLANK_STACK.width / 2 + 0.007
  for (const u of [-0.13, 0.13]) {
    for (const v of [-edge, edge]) {
      pushSlab(p, c, at(u, BASE_Y + height / 2, v), [0.026, height, 0.015], PLANK_STACK.yaw, C.woodDark)
    }
    pushSlab(p, c, at(u, BASE_Y + height + 0.006, 0), [0.026, 0.012, edge * 2 + 0.015], PLANK_STACK.yaw, C.woodDark)
  }
}

export function pushLooseLog(p: number[], c: number[]): void {
  const at = frameOf(LOOSE_LOG)
  const half = LOOSE_LOG.length / 2, y = BASE_Y * 0.5 + LOOSE_LOG.radius
  pushLog(p, c, at(-half, y, 0), at(half, y, 0), LOOSE_LOG.radius, 7, C.wood)
}

export function pushSawDust(p: number[], c: number[]): void {
  const { x, z, yaw } = SAW_TABLE
  pushDisc(p, c, x, z, 0.312, 12, PATCH_Y, C.dirt, 1, 6)
  pushDisc(p, c, LOG_STACK.x, LOG_STACK.z, 0.238, 10, PATCH_Y + 0.0002, C.dirt, 1, 7)
  pushDisc(p, c, LOOSE_LOG.x, LOOSE_LOG.z, 0.152, 9, PATCH_Y + 0.0004, C.dirt, 1, 2)
  const [dx, , dz] = table(-0.05, 0, 0.165)
  pushDisc(p, c, dx, dz, 0.132, 9, PATCH_Y + 0.001, C.endGrain, 1, 4)
  for (const [u, v, angle] of [[-0.192, 0.178, 0.25], [-0.084, 0.237, 1.1], [0.02, 0.194, 2.8],
    [0.16, 0.206, 1.5], [-0.29, 0.018, 0.76], [0.307, -0.04, 0.32]] as const) {
    pushSlab(p, c, table(u, 0.013, v), [0.064, 0.013, 0.024], yaw + angle, C.woodLight)
  }
}

export const SAWMILL_SHADOW = {
  tent: { ...TENT, radius: 0.935 },
  table: { ...SAW_TABLE, radius: 0.604 },
  logStack: { ...LOG_STACK, radius: 0.524 },
  sign: { ...LOG_SIGN, radius: 0.238 },
  plankStack: { ...PLANK_STACK, radius: 0.448 },
  looseLog: { ...LOOSE_LOG, radius: 0.246 },
}
export const STUMP_SHADOWS = STUMPS.map(({ x, z, radius }) => ({ x, z, radius: radius * 2.9 }))

export function buildSawmillGeometry(): FinishedBuilding {
  const p: number[] = [], c: number[] = []
  const tent = pushTent(p, c, TENT, 'forester', SAWMILL_TENT)
  pushFence(p, c, FENCE, FENCE_TONE)
  pushSawDust(p, c)
  pushSawTableBase(p, c)
  pushSawBlade(p, c)
  pushSawBoard(p, c)
  pushLogStack(p, c, LOG_STACK)
  pushPlankStack(p, c, PLANK_STACK)
  pushPlankTies(p, c)
  pushLogSignPost(p, c)
  pushLogSignLog(p, c)
  const flag = pushLogSignFlag(p, c)
  for (const stump of STUMPS) pushStump(p, c, stump.x, stump.z, stump.radius, stump.height)
  pushLooseLog(p, c)

  const glow: number[] = [], tint: number[] = [], shadow: number[] = []
  pushTentGlow(glow, tint, TENT, tent, { floorY: GLOW_Y })
  pushSoftShadow(shadow, [...Object.values(SAWMILL_SHADOW), ...STUMP_SHADOWS])
  return {
    parts: {
      body: buildingGeometryOf(p, c, 'sawmill-body', [...tentSwayRanges(tent, TENT), flag]),
      shadow: buildingGeometryOf(shadow, [], 'sawmill-shadow'),
      doorGlow: buildingGeometryOf(glow, tint, 'sawmill-door-glow'),
    },
    flags: [], trees: TREES,
  }
}
