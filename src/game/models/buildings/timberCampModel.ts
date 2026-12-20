/** 林场：原伐木场换深绿帆布，东边添一格从育苗到定植的小院。 */
import { BASE_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushBarrel, pushBeam, pushDisc, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { TAU, buildingGeometryOf, localFrame, polarPoint, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { fenceLinePosts, pushFenceLinePost } from '@src/game/models/kit/fence'
import { quadSide, tri } from '@src/game/models/kit/light'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { tentSwayRanges } from '@src/game/models/parts/tentModel'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushLumberCamp, pushLumberCampGlow, pushLumberShadow } from './lumberCampModel'
import { FENCE_TONE, TENT, TREES as CAMP_TREES } from './lumberCampStyle'
import {
  BARREL, BENCH, BED, BUNDLE, CLODS, PEBBLES, PIT, SPADE, TIMBER_TENT as F,
  YARD_FENCE, YARD_GROUND, YARD_TREES,
} from './timberCampStyle'

const bedFrame = localFrame(BED.x, BED.z, BED.yaw)
const soilY = BASE_Y + 0.077
const benchFrame = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
const benchY = BASE_Y + BENCH.height
const shadeY = benchY + 0.365

/** 三层错开的松枝，底层略微垂到苗床。 */
function pushSeedling(positions: number[], colors: number[], x: number, z: number, y: number, height: number): void {
  pushBeam(positions, colors, [x, y, z], [x, y + height * 0.42, z], height * 0.061, C.bark, 5)
  for (const [i, tone] of [F.band, C.sproutDark, C.sprout].entries()) {
    const r = height * (0.312 - i * 0.055)
    const base = y + height * (0.19 + i * 0.216)
    const peak: Vec3 = [x, base + height * 0.378, z]
    const at = (j: number) => polarPoint(x, z, r, (j + i * 0.5) * TAU / 7, base)
    for (let j = 0; j < 7; j++) {
      const a = at(j)
      const b = at(j + 1)
      const tip = polarPoint(x, z, r * 1.12, (j + 0.5 + i * 0.5) * TAU / 7, base - 0.084 * height)
      const hint: Vec3 = [tip[0] - x, r, tip[2] - z]
      tri(positions, colors, a, tip, peak, tone, 1, hint)
      tri(positions, colors, tip, b, peak, tone, 0.9, hint)
    }
  }
}

export function pushSeedBedBox(positions: number[], colors: number[]): void {
  const { length, width, yaw } = BED
  for (const side of [-1, 1]) {
    const [x, z] = bedFrame(0, side * width / 2)
    pushSlab(positions, colors, [x, 0.059, z], [length, 0.104, 0.027], yaw, C.woodLight)
    const [ex, ez] = bedFrame(side * length / 2, 0)
    pushSlab(positions, colors, [ex, 0.059, ez], [0.027, 0.104, width], yaw, C.wood)
    for (const end of [-1, 1]) {
      const [px, pz] = bedFrame(side * length / 2, end * width / 2)
      pushBeam(positions, colors, [px, 0.006, pz], [px, 0.147, pz], 0.032, C.bark, 5, C.endGrain)
    }
  }
}

export function pushSeedBedSoil(positions: number[], colors: number[]): void {
  pushSlab(positions, colors, [BED.x, soilY - 0.014, BED.z], [BED.length, 0.028, BED.width], BED.yaw, C.soilDark)
}

export function pushSeedBedSeedlings(positions: number[], colors: number[]): void {
  for (const row of [-1, 1]) {
    for (const column of [-1, 0, 1]) {
      const [x, z] = bedFrame(column * BED.length * 0.315, row * BED.width * 0.241)
      pushDisc(positions, colors, x, z, 0.072, 8, soilY + 0.002, C.dirt)
      pushSeedling(positions, colors, x, z, soilY, (row < 0 ? 0.236 : 0.177) + wobble(column + row * 5, 7) * 0.033)
    }
  }
}

export function pushPottingBenchFrame(positions: number[], colors: number[]): void {
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const [x, z] = benchFrame(side * (BENCH.width / 2 - 0.024), end * (BENCH.depth / 2 - 0.024))
      pushBeam(positions, colors, [x, 0.008, z], [x, end < 0 ? shadeY : benchY, z], 0.024, C.wood, 6, C.endGrain)
    }
    const [x, z] = benchFrame(side * (BENCH.width / 2 - 0.024), 0)
    pushSlab(positions, colors, [x, shadeY - 0.036, z], [0.031, 0.038, 0.319], BENCH.yaw, C.bark, 0.24)
  }
  pushSlab(positions, colors, [BENCH.x, benchY - 0.02, BENCH.z], [BENCH.width, 0.04, BENCH.depth], BENCH.yaw, C.woodLight)
}

/** 后柱挑出的斜棚，黄边下垂成一排松枝状的尖瓣。 */
export function pushBenchAwning(positions: number[], colors: number[]): void {
  const at = (u: number, v: number, drop = 0): Vec3 => {
    const [x, z] = benchFrame(u * (BENCH.width + 0.09), v)
    return [x, shadeY - 0.01 - v * 0.245 - drop + 0.032 * (1 - 4 * u * u), z]
  }
  const normal: Vec3 = [-Math.sin(BENCH.yaw), 0, Math.cos(BENCH.yaw)]
  for (let i = 0; i < 7; i++) {
    const a = i / 7 - 0.5
    const b = a + 1 / 7
    const tone = i % 2 ? F.canvas : F.band
    quadSide(positions, colors, at(a, -0.18), at(b, -0.18), at(b, 0.163), at(a, 0.163), tone, 1, [0, 1, 0])
    quadSide(positions, colors, at(a, 0.163), at(b, 0.163), at(b, 0.19), at(a, 0.19), F.trim, 1, [0, 1, 0])
    tri(positions, colors, at(a, 0.19), at(b, 0.19), at((a + b) / 2, 0.19, 0.061), F.band, 1, normal)
  }
}

export function pushPottingBenchTray(positions: number[], colors: number[]): void {
  const [x, z] = benchFrame(-0.085, 0.025)
  pushSlab(positions, colors, [x, benchY + 0.025, z], [0.275, 0.05, 0.154], BENCH.yaw, C.bark)
  pushSlab(positions, colors, [x, benchY + 0.05, z], [0.245, 0.009, 0.129], BENCH.yaw, C.soilDark)
  for (const i of [-1, 0, 1]) {
    const [px, pz] = benchFrame(-0.085 + i * 0.086, 0.025)
    pushSeedling(positions, colors, px, pz, benchY + 0.054, i === 0 ? 0.138 : 0.114)
  }
}

export function pushPottingBenchCrate(positions: number[], colors: number[]): void {
  const [x, z] = benchFrame(0.147, 0.03)
  pushSlab(positions, colors, [x, benchY + 0.052, z], [0.135, 0.104, 0.15], BENCH.yaw, C.wood)
  pushSlab(positions, colors, [x, benchY + 0.101, z], [0.115, 0.013, 0.13], BENCH.yaw, C.soilDark)
}

export function pushSaplingBundle(positions: number[], colors: number[]): void {
  const { x, z, yaw, count, lean, height } = BUNDLE
  const at = localFrame(x, z, yaw)
  pushPebble(positions, colors, x, z, 0.104, 0.112, C.canvasShade, PATCH_Y + 0.004)
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1) - 0.5
    const [fx, fz] = at(u * 0.04, 0)
    const [tx, tz] = at(u * 0.238, -lean + (i % 2 ? 0.033 : -0.033))
    const y = height * (1 + wobble(i, 7) * 0.24)
    pushBeam(positions, colors, [fx, BASE_Y, fz], [tx, y, tz], 0.014, i % 2 ? C.bark : C.woodLight, 5, C.endGrain)
    const [lx, lz] = at(u * 0.238 + (i % 2 ? 0.021 : -0.021), -lean)
    pushPebble(positions, colors, lx, lz, 0.042, 0.079, i % 2 ? C.sprout : C.sproutDark, y - 0.034)
  }
  const [ax, az] = at(0, -0.026)
  const [bx, bz] = at(0, -0.042)
  pushBeam(positions, colors, [ax, 0.096, az], [bx, 0.164, bz], 0.076, C.flag, 8, C.pennant)
}

export function pushPlantingPit(positions: number[], colors: number[]): void {
  const { x, z, radius } = PIT
  pushDisc(positions, colors, x, z, radius, 10, PATCH_Y, C.dirt, 1, 2)
  pushDisc(positions, colors, x, z, radius * 0.74, 9, PATCH_Y + 0.0008, C.soilDark, 0.95, 4)
  pushPebble(positions, colors, x - 0.19, z - 0.095, 0.066, 0.052, C.soilDark, PATCH_Y + 0.004)
  pushPebble(positions, colors, x - 0.135, z - 0.159, 0.046, 0.033, C.dirt, PATCH_Y + 0.003)
}

export function pushSaplingStakes(positions: number[], colors: number[]): void {
  const { x, z, radius, stakeHeight } = PIT
  const tie = (i: number) => polarPoint(x, z, 0.098, i * TAU / 3 + 0.5, BASE_Y + stakeHeight * 0.84)
  for (let i = 0; i < 3; i++) {
    const angle = i * TAU / 3 + 0.5
    const foot = polarPoint(x, z, radius, angle, BASE_Y)
    const tip = polarPoint(x, z, 0.078, angle, BASE_Y + stakeHeight)
    pushBeam(positions, colors, foot, tip, 0.015, C.wood, 5, C.endGrain)
    pushBeam(positions, colors, tie(i), tie(i + 1), 0.009, C.rope, 4)
  }
}

export function pushSpade(positions: number[], colors: number[]): void {
  const { x, z, yaw } = SPADE
  const frame = localFrame(x, z, yaw)
  const at = (u: number, y: number): Vec3 => {
    const [px, pz] = frame(u - y * 0.235, 0)
    return [px, y, pz]
  }
  pushSlab(positions, colors, at(0, 0.065), [0.112, 0.119, 0.022], yaw, C.fishDark)
  pushSlab(positions, colors, at(0, 0.017), [0.116, 0.028, 0.026], yaw, C.snow)
  pushBeam(positions, colors, at(0, 0.087), at(0, 0.346), 0.017, C.woodLight, 6)
  for (const side of [-1, 1]) {
    pushBeam(positions, colors, at(0, 0.33), at(side * 0.052, 0.416), 0.013, C.bark, 5)
  }
  pushBeam(positions, colors, at(-0.064, 0.416), at(0.064, 0.416), 0.019, C.flag, 6, C.endGrain)
}

export function pushYardDirtPatch(positions: number[], colors: number[], index: number): void {
  const patch = YARD_GROUND[index]!
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, 10, PATCH_Y + index * 0.0001, C.dirt, patch.bias, patch.seed)
}

export function pushTimberClods(positions: number[], colors: number[]): void {
  for (const clod of CLODS) {
    pushPebble(positions, colors, clod.x, clod.z, clod.size, clod.size * 0.7, C.soilDark, PATCH_Y + 0.003)
  }
}

export function pushTimberPebble(positions: number[], colors: number[], index: number): void {
  const { x, z, size } = PEBBLES[index]!
  pushPebble(positions, colors, x, z, size, size * 0.8, C.stone, PATCH_Y + 0.002)
}

export function pushYardBarrel(positions: number[], colors: number[]): void {
  pushBarrel(positions, colors, { ...BARREL, top: 'water' })
}

export const TIMBER_SHADOW = {
  bed: { x: BED.x, z: BED.z, radius: 0.55 },
  bench: { x: BENCH.x, z: BENCH.z, radius: 0.62 },
  bundle: { x: BUNDLE.x, z: BUNDLE.z, radius: 0.42 },
  barrel: { x: BARREL.x, z: BARREL.z, radius: 0.3 },
} as const

export function pushTimberShadow(positions: number[]): void {
  pushSoftShadow(positions, Object.values(TIMBER_SHADOW))
}

function pushYardFrame(positions: number[], colors: number[]): void {
  pushSeedBedBox(positions, colors)
  pushPottingBenchFrame(positions, colors)
  pushSaplingBundle(positions, colors)
  pushYardBarrel(positions, colors)
  pushSpade(positions, colors)
}

export function pushTimberYardSite(positions: number[], colors: number[]): void {
  fenceLinePosts(YARD_FENCE).slice(0, 5).forEach((_, i) =>
    pushFenceLinePost(positions, colors, YARD_FENCE, i, FENCE_TONE))
  pushYardFrame(positions, colors)
}

export function buildTimberCampGeometry(): FinishedBuilding {
  const positions: number[] = []
  const colors: number[] = []
  const tentSway = pushLumberCamp(positions, colors, F)
  pushFenceLine(positions, colors, YARD_FENCE, Infinity, FENCE_TONE)
  YARD_GROUND.forEach((_, i) => pushYardDirtPatch(positions, colors, i))
  pushTimberClods(positions, colors)
  PEBBLES.forEach((_, i) => pushTimberPebble(positions, colors, i))
  pushYardFrame(positions, colors)
  pushSeedBedSoil(positions, colors)
  pushSeedBedSeedlings(positions, colors)
  pushPottingBenchTray(positions, colors)
  pushPottingBenchCrate(positions, colors)
  pushBenchAwning(positions, colors)
  pushPlantingPit(positions, colors)
  pushSaplingStakes(positions, colors)
  const doors: number[] = []
  const lights: number[] = []
  pushLumberCampGlow(doors, lights, tentSway)
  const shadow: number[] = []
  pushLumberShadow(shadow)
  pushTimberShadow(shadow)
  return {
    parts: {
      body: buildingGeometryOf(positions, colors, 'timber-body', tentSwayRanges(tentSway, TENT)),
      shadow: buildingGeometryOf(shadow, [], 'timber-shadow'),
      doorGlow: buildingGeometryOf(doors, lights, 'timber-door-glow'),
    },
    flags: [],
    trees: [...CAMP_TREES, ...YARD_TREES],
  }
}
