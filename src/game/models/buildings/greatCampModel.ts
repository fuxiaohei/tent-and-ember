/** 三格大帐：主帐门廊、火塘院与住帐院。各件由工地、扩建骨架和成品共用。 */
import { clamp01 } from '@src/game/core/math'
import type { FinishedBuilding } from '@src/game/models/types'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import {
  pushBarrel, pushBeam, pushDisc, pushLog, pushPebble, pushRingBand, pushSlab,
} from '@src/game/models/kit/primitives'
import { quadSide, tri } from '@src/game/models/kit/light'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import {
  buildingGeometryOf, localFrame, polarPoint, TAU, wobble, type SwayRange, type Vec3,
} from '@src/game/models/kit/geometry'
import { pushFlagpoleBase, pushFlagpoleCap, buildFlagGeometry, type FlagpoleShape } from '@src/game/models/parts/flagModel'
import { pushTent, pushTentGlow, tentRadius, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { pushTotemRough } from '@src/game/models/parts/totemModel'
import { pushFireRing, pushFireplaceUnlit } from './campModel'
import { BASE_FABRIC as F, TURQUOISE } from './campStyle'
import { buildCampFlag, pushDoorMat, pushRam } from './campDetails'
import {
  BACK_FENCE, BENCH, BONFIRE, BUCKET, CLOTHESLINE, DRUM, FIRE_BUCKET, FLAGPOLE,
  HEARTH, HEARTH_LOGS, HOOP_T, LINE_SHADOWS, PENNANTS, PORCH, porchFrame, RACK, SAPLINGS,
  SITE_TENTS, SOUTH_FENCE, STONES, STONE_FENCE, STONE_TONE, STUB_EAST_FENCE, STUB_WEST_FENCE,
  STUMPS, STUMP_RADIUS, TENT, TENTS, TOTEM, WING_TREES, WOOD_PILE, YARD_HEARTH, YARD_LOGS, YARD_TREES,
} from './greatCampStyle'

export function pushPorchPosts(positions: number[], colors: number[]): void {
  for (const { x, z, height } of PENNANTS) {
    pushBeam(positions, colors, [x, 0.007, z], [x, BASE_Y + height, z], 0.029, STONE_TONE.dark, 6, F.trim)
    pushBeam(positions, colors, [x, 0.008, z], [x, 0.088, z], 0.048, C.stone, 6, C.stoneCut)
    pushBeam(positions, colors, [x, PORCH.frontY, z], [x, PORCH.frontY + 0.08, z], 0.038, F.trim, 6, F.trim)
  }
}

export function pushPorchRigging(positions: number[], colors: number[]): void {
  for (const [i, { x, z }] of PENNANTS.entries()) {
    const [sx, sz] = porchFrame(i ? 0.415 : -0.415, 0.86)
    pushBeam(positions, colors, [x, BASE_Y + PORCH.frontY, z], [sx, 0.065, sz], 0.008, C.rope, 4)
    pushBeam(positions, colors, [sx, 0.005, sz], [sx, 0.1, sz], 0.017, C.wood, 4, C.endGrain)
  }
}

/** 天幕随帐肩向外展开，金星与红布按同一组横截面拼合。 */
export function pushPorchCanopy(positions: number[], colors: number[]): void {
  const { backZ, frontZ, backY, frontY, sag } = PORCH
  const at = (u: number, t: number, drop = 0): Vec3 => {
    const [x, z] = porchFrame(u * (0.14 + 0.18 * t), backZ + (frontZ - backZ) * t)
    const y = backY + (frontY - backY) * t - sag * Math.sin(Math.PI * t)
    return [x, BASE_Y + y - drop, z]
  }
  const front: Vec3 = [-Math.sin(TENT.yaw), 0, Math.cos(TENT.yaw)]
  // 每行是沿棚深的进度和该处星纹的半宽。
  const rows = [[0, 0], [0.24, 0], [0.443, 0.127], [0.52, 0.415], [0.597, 0.127], [0.8, 0], [1, 0]] as const
  for (const side of [-1, 1]) {
    for (let j = 1; j < rows.length; j++) {
      const [a, wa] = rows[j - 1]!
      const [b, wb] = rows[j]!
      const band = (lo: number, hi: number, tone: typeof F.band, end = lo) => {
        quadSide(positions, colors, at(side * lo, a), at(side * hi, a), at(side * hi, b), at(side * end, b), tone, 1, [0, 1, 0])
      }
      if (wa) tri(positions, colors, at(0, a), at(side * wa, a), at(side * wb, b), F.trim, 1, [0, 1, 0])
      if (wb) tri(positions, colors, at(0, a), at(side * wb, b), at(0, b), F.trim, 1, [0, 1, 0])
      band(wa, 0.55, F.band, wb)
      band(0.55, 0.9, F.canvas)
      band(0.9, 1, F.trim)
    }
  }
  for (let i = 0; i < 5; i++) {
    const edge = (k: number, hem = 0) => at(i * 0.4 - 1 + k * 0.1, 1, 0.027 + Math.sin(k * Math.PI / 4) * 0.048 + hem)
    for (let j = 0; j < 4; j++) {
      const a = i * 0.4 - 1 + j * 0.1
      quadSide(positions, colors, at(a, 1), at(a + 0.1, 1), edge(j + 1), edge(j), F.band, 1, front)
      quadSide(positions, colors, edge(j), edge(j + 1), edge(j + 1, 0.013), edge(j, 0.013), F.trim, 1, front)
    }
  }
}

export function buildPorchPennant(pole: FlagpoleShape) {
  return buildFlagGeometry(pole, TURQUOISE, C.water)
}

export function pushLogPile(positions: number[], colors: number[], x: number, z: number, yaw: number): void {
  const at = localFrame(x, z, yaw)
  for (const offset of [-0.037, 0.037]) {
    const [ax, az] = at(-0.135, offset)
    const [bx, bz] = at(0.135, offset)
    pushLog(positions, colors, [ax, 0.042, az], [bx, 0.042, bz], 0.036, 5, offset < 0 ? C.bark : C.wood, false)
  }
}

export function pushBonfireBed(positions: number[], colors: number[]): void {
  pushDisc(positions, colors, BONFIRE.x, BONFIRE.z, 0.365, 14, PATCH_Y, C.dirt, 1, 3)
}

export function pushBonfireAsh(positions: number[], colors: number[]): void {
  pushDisc(positions, colors, BONFIRE.x, BONFIRE.z, 0.25, 12, PATCH_Y + 0.001, C.ash, 1, 5)
}

export function pushBonfireStone(positions: number[], colors: number[], index: number): void {
  const angle = (index / 10) * TAU + 0.2
  const size = 0.078 + wobble(index, 23) * 0.018
  const x = BONFIRE.x + Math.cos(angle) * 0.31
  const z = BONFIRE.z + Math.sin(angle) * 0.31
  pushPebble(positions, colors, x, z, size, size * 0.99, index % 2 ? C.stone : C.stoneCut, PATCH_Y + 0.002)
}

export function pushBonfireLogs(positions: number[], colors: number[]): void {
  for (let index = 0; index < 7; index++) {
    const angle = (index / 7) * TAU + 0.5
    const at = (r: number, y: number) => polarPoint(BONFIRE.x, BONFIRE.z, r, angle, y)
    pushLog(positions, colors, at(0.268, 0.069), at(0.05, 0.34), 0.046, 5, index % 2 ? C.bark : C.wood, false)
  }
}

export function pushBonfire(positions: number[], colors: number[]): void {
  pushBonfireBed(positions, colors)
  pushBonfireAsh(positions, colors)
  for (let index = 0; index < 10; index++) pushBonfireStone(positions, colors, index)
  pushBonfireLogs(positions, colors)
}

export function pushStump(positions: number[], colors: number[], { x, z }: { x: number; z: number }, radius = 0.072): void {
  pushLog(positions, colors, [x, BASE_Y + 0.006, z], [x, BASE_Y + 0.15, z], radius, 8, C.bark, true)
}

/** 鼓腰用相间的三角拼色，槌头朝上。 */
export function pushDrum(positions: number[], colors: number[]): void {
  const { x, z, yaw } = DRUM
  const edge = (i: number, y: number) => polarPoint(x, z, 0.144, i * TAU / 10, y)
  for (let i = 0; i < 10; i++) {
    const a = edge(i, 0.042)
    const b = edge(i + 1, 0.042)
    const c = edge(i + 1, 0.24)
    const d = edge(i, 0.24)
    const hint: Vec3 = [a[0] - x, 0, a[2] - z]
    tri(positions, colors, a, b, c, F.band, 1, hint)
    tri(positions, colors, a, c, d, F.trim, 1, hint)
  }
  for (const y of [0.01, 0.235]) {
    pushBeam(positions, colors, [x, y, z], [x, y + 0.038, z], 0.15, TURQUOISE, 10, F.canvas)
  }
  const at = localFrame(x, z, yaw)
  for (const side of [-1, 1]) {
    const [ax, az] = at(side * 0.16, 0.155)
    const [bx, bz] = at(side * 0.13, 0.09)
    pushBeam(positions, colors, [ax, 0.01, az], [bx, 0.31, bz], 0.013, C.woodDark, 4)
    pushPebble(positions, colors, bx, bz, 0.036, 0.06, F.band, 0.294)
  }
}

export function pushRack(positions: number[], colors: number[]): void {
  const frame = localFrame(RACK.x, RACK.z, RACK.yaw)
  const at = (u: number, y: number): Vec3 => {
    const [x, z] = frame(u, 0)
    return [x, y, z]
  }
  for (const u of [-0.32, 0.32]) {
    pushBeam(positions, colors, at(u, 0.01), at(u, 0.55), 0.028, C.wood, 5, C.endGrain)
  }
  pushBeam(positions, colors, at(-0.38, 0.51), at(0.38, 0.51), 0.029, C.bark, 5, C.endGrain)
  for (const offset of [-0.18, 0, 0.18]) {
    const length = offset ? 0.19 : 0.25
    pushBeam(positions, colors, at(offset, 0.425), at(offset, 0.51), 0.013, C.rope, 4)
    pushSlab(positions, colors, at(offset, 0.44 - length / 2), [0.096, length, 0.05], RACK.yaw, C.fruitDark)
    pushSlab(positions, colors, at(offset, 0.44 - length * 0.68), [0.1, 0.032, 0.055], RACK.yaw, C.canvasShade)
  }
}

const lineTop = BASE_Y + CLOTHESLINE.height
function lineAt(t: number, down = 0): Vec3 {
  const { ax, az, bx, bz } = CLOTHESLINE
  return [ax + (bx - ax) * t, lineTop - down, az + (bz - az) * t]
}

export function pushClotheslineFrame(positions: number[], colors: number[]): void {
  for (const end of [0, 1]) {
    pushBeam(positions, colors, lineAt(end, lineTop - 0.01), lineAt(end, -0.035), 0.026, C.wood, 5, C.endGrain)
  }
  pushBeam(positions, colors, lineAt(0), lineAt(1), 0.009, C.rope, 4)
}

/** 织巾上沿与晾绳共线，折面和织边共用同一高度的柔度。 */
export function pushClotheslineCloths(positions: number[], colors: number[]): readonly SwayRange[] {
  const start = positions.length / 3
  for (const [i, t] of CLOTHESLINE.strips.entries()) {
    const length = i === 1 ? 0.27 : 0.205
    const tone = [TURQUOISE, F.band, F.trim][i]!
    const at = (u: number, down: number): Vec3 => {
      const [x, y, z] = lineAt(t + u * 0.112, down)
      return [x, y, z + down * (u === 0 ? 0.15 : 0.03)]
    }
    for (const u of [-1, 0]) {
      const hem = [0, length - 0.059, length - 0.035, length]
      for (let j = 1; j < hem.length; j++) {
        const a = hem[j - 1]!
        const b = hem[j]!
        quadSide(positions, colors, at(u, a), at(u + 1, a), at(u + 1, b), at(u, b), j === 2 ? F.canvas : tone, 1, [0, 0, 1])
      }
    }
  }
  return [{ start, end: positions.length / 3, flex: y => clamp01((lineTop - y) * 3.7) }]
}

export function pushBench(positions: number[], colors: number[]): void {
  const at = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * 0.15, 0)
    pushBeam(positions, colors, [x, 0.01, z], [x, 0.14, z], 0.046, STONE_TONE.dark, 5)
  }
  pushSlab(positions, colors, [BENCH.x, 0.155, BENCH.z], [0.43, 0.057, 0.16], BENCH.yaw, C.stoneCut)
}

export function pushBucket(positions: number[], colors: number[], spot = BUCKET): void {
  pushBarrel(positions, colors, { ...spot, radius: 0.102, height: 0.16, top: 'water' })
}

export function pushStones(positions: number[], colors: number[]): void {
  for (const [i, { x, z, size }] of STONES.entries()) {
    pushDisc(positions, colors, x, z, size, 7, 0.014, i % 2 ? C.stoneCut : C.canvasShade, 1, 17 + i)
  }
}

export function pushBonfireFlame(positions: number[], heights: number[], cores: number[]): void {
  const start = positions.length
  pushFlame(positions, heights, cores)
  for (let i = start; i < positions.length; i++) positions[i] = positions[i]! * 2.2
}

export function pushBonfireGlow(positions: number[], colors: number[]): void {
  pushGlow(positions, colors, BONFIRE.x, BONFIRE.z, 1, GLOW_Y)
}

export function pushHoop(positions: number[], colors: number[]): void {
  const r = tentRadius(TENT, HOOP_T)
  pushRingBand(positions, colors, TENT.x, TENT.z, r - 0.009, r + 0.024, BASE_Y + HOOP_T * TENT.height, TENT.sides, F.trim)
}

export function pushGreatCampShadow(positions: number[], site = false): void {
  const tents = site ? SITE_TENTS : TENTS
  pushSoftShadow(positions, [
    ...tents.map(({ shape, shadow }) => ({ x: shape.x, z: shape.z, radius: shadow })),
    { x: BONFIRE.x, z: BONFIRE.z, radius: 0.5 },
    { x: HEARTH.x, z: HEARTH.z, radius: 0.32 },
    { x: FLAGPOLE.x, z: FLAGPOLE.z, radius: 0.3 },
    { x: TOTEM.x, z: TOTEM.z, radius: 0.36 },
    { x: DRUM.x, z: DRUM.z, radius: 0.26 },
    { x: RACK.x, z: RACK.z, radius: 0.16 },
    ...LINE_SHADOWS,
    { x: FIRE_BUCKET.x, z: FIRE_BUCKET.z, radius: 0.2 },
  ])
  if (!site) pushSoftShadow(positions, [
    { x: BENCH.x, z: BENCH.z, radius: 0.26 },
    { x: BUCKET.x, z: BUCKET.z, radius: 0.2 },
    { x: YARD_HEARTH.x, z: YARD_HEARTH.z, radius: 0.3 },
  ])
}

/** 工地与成品里已搬到位的两院家当。 */
export function pushYards(positions: number[], colors: number[]): void {
  pushFireplaceUnlit(positions, colors, HEARTH)
  pushLogPile(positions, colors, HEARTH_LOGS.x, HEARTH_LOGS.z, HEARTH_LOGS.yaw)
  pushBonfire(positions, colors)
  for (const stump of STUMPS) pushStump(positions, colors, stump, STUMP_RADIUS)
  pushDrum(positions, colors)
  pushRack(positions, colors)
  pushLogPile(positions, colors, WOOD_PILE.x, WOOD_PILE.z, WOOD_PILE.yaw)
  pushBucket(positions, colors, FIRE_BUCKET)
  pushClotheslineFrame(positions, colors)
}

export function buildGreatCampGeometry(): FinishedBuilding {
  const positions: number[] = []
  const colors: number[] = []
  const doors: number[] = []
  const lights: number[] = []
  const ranges: SwayRange[] = []
  for (const { shape: tent, variant, fabric } of TENTS) {
    const sway = pushTent(positions, colors, tent, variant, fabric)
    ranges.push(...tentSwayRanges(sway, tent))
    pushTentGlow(doors, lights, tent, sway, { floorY: GLOW_Y })
  }
  for (const line of [BACK_FENCE, SOUTH_FENCE, STUB_EAST_FENCE, STUB_WEST_FENCE]) {
    pushFenceLine(positions, colors, line, Infinity, STONE_FENCE)
  }
  pushPorchPosts(positions, colors)
  pushPorchRigging(positions, colors)
  pushPorchCanopy(positions, colors)
  pushFlagpoleBase(positions, colors, FLAGPOLE)
  pushFlagpoleCap(positions, colors, FLAGPOLE)
  pushTotemRough(positions, colors, TOTEM)
  pushRam(positions, colors, TOTEM)
  pushDoorMat(positions, colors, TENT)
  pushHoop(positions, colors)
  pushYards(positions, colors)
  pushBench(positions, colors)
  pushBucket(positions, colors)
  pushFireRing(positions, colors, YARD_HEARTH)
  pushLogPile(positions, colors, YARD_LOGS.x, YARD_LOGS.z, YARD_LOGS.yaw)
  pushStones(positions, colors)
  ranges.push(...pushClotheslineCloths(positions, colors))

  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushBonfireFlame(flamePositions, flameHeights, flameCores)
  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushBonfireGlow(glowPositions, glowColors)
  const shadowPositions: number[] = []
  pushGreatCampShadow(shadowPositions)
  return {
    parts: {
      body: buildingGeometryOf(positions, colors, 'great-camp-body', ranges),
      shadow: buildingGeometryOf(shadowPositions, [], 'great-camp-shadow'),
      doorGlow: buildingGeometryOf(doors, lights, 'great-camp-door-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'great-camp-flame'),
      flameAt: { x: BONFIRE.x, y: BONFIRE.baseY, z: BONFIRE.z },
      glow: buildingGeometryOf(glowPositions, glowColors, 'great-camp-glow'),
    },
    flags: [buildCampFlag(FLAGPOLE), ...PENNANTS.map(buildPorchPennant)],
    trees: [...SAPLINGS, ...WING_TREES, ...YARD_TREES],
  }
}
