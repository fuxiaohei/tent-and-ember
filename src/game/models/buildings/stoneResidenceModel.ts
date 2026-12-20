import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { oval, wrap, pushBeam, pushDisc, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { localFrame, TAU, type SwayRange, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { pushLeaf } from '@src/game/models/fields/leaf'
import { YARD_FENCE } from './timberCampStyle'
import { STONE_FENCE } from './greatCampStyle'
import { pushStump } from './greatCampModel'
import { finishResidence, residenceYard } from './residenceModel'
import { CHILD_FABRIC, RESIDENCE_TENT, TREES } from './residenceStyle'
import {
  ANNEX_BENCH, ANNEX_JAR, ANNEX_RACK, ANNEX_TREES, MID_TENT, PLOT, SMALL_TENT,
  STONE_RESIDENCE_TENT, STUMP, YARD_GROUND,
} from './stoneResidenceStyle'

export function pushWaterJar(p: number[], c: number[]): void {
  const { x, z, radius, height } = ANNEX_JAR
  const ring = (t: number, r: number) => oval(BASE_Y + height * t, radius * r, radius * r, z, x)
  const foot = ring(0, 0.64), belly = ring(0.48, 1), shoulder = ring(0.72, 0.95)
  const neck = ring(0.88, 0.67), lip = ring(1, 0.76)
  wrap(p, c, foot, belly, C.band)
  wrap(p, c, belly, shoulder, C.canvas)
  wrap(p, c, shoulder, neck, C.flagLight)
  wrap(p, c, neck, lip, C.band)
  wrap(p, c, lip, ring(0.96, 0.61), C.canvasShade)
  pushDisc(p, c, x, z, radius * 0.71, 10, BASE_Y + height * 0.96, C.water)
}

export function pushCornerBench(p: number[], c: number[]): void {
  const { x, z, yaw } = ANNEX_BENCH
  const at = localFrame(x, z, yaw)
  const point = (u: number, h: number, v: number): Vec3 => {
    const [px, pz] = at(u, v)
    return [px, BASE_Y + h, pz]
  }
  pushSlab(p, c, point(0, 0.118, 0), [0.338, 0.052, 0.128], yaw, C.stoneCut)
  pushSlab(p, c, point(0.105, 0.118, 0.148), [0.128, 0.052, 0.168], yaw, C.stoneCut)
  for (const [u, v] of [[-0.116, 0], [0.105, 0], [0.105, 0.18]] as const) {
    pushSlab(p, c, point(u, 0.046, v), [0.073, 0.092, 0.095], yaw, C.stoneDark)
  }
  pushSlab(p, c, point(-0.067, 0.162, 0), [0.144, 0.036, 0.126], yaw - 0.1, C.pennant)
}

const rackFrame = localFrame(ANNEX_RACK.x, ANNEX_RACK.z, ANNEX_RACK.yaw)
const rackTop = BASE_Y + 0.356
function rackPoint(u: number, y: number, v: number): Vec3 {
  const [x, z] = rackFrame(u, v)
  return [x, y, z]
}

export function pushDryingRack(p: number[], c: number[]): void {
  const half = ANNEX_RACK.width / 2
  for (const u of [-half, half]) {
    for (const side of [-1, 1]) {
      pushBeam(p, c, rackPoint(u, BASE_Y, side * 0.098), rackPoint(u, rackTop + 0.037, -side * 0.032), 0.017, C.wood, 6, C.endGrain)
    }
  }
  pushBeam(p, c, rackPoint(-half - 0.046, rackTop, 0), rackPoint(half + 0.046, rackTop, 0), 0.02, C.woodDark, 6)
}

/** 两床拼色被面跨过晾杆，前后两片在杆顶相接。 */
export function pushQuilts(p: number[], c: number[]): SwayRange[] {
  const ranges: SwayRange[] = []
  for (const [u, tone, length] of [[-0.106, CHILD_FABRIC.band, 0.238], [0.106, RESIDENCE_TENT.band, 0.195]] as const) {
    for (const side of [-1, 1]) {
      const hint: Vec3 = [-Math.sin(ANNEX_RACK.yaw) * side, 0.25, Math.cos(ANNEX_RACK.yaw) * side]
      const edge = (x: number, d: number) => rackPoint(u + x, rackTop + 0.029 - d, side * (Math.min(d, 0.03) + d * 0.114))
      const start = p.length / 3
      let prev = 0
      for (const [d, ink] of [[0.03, tone], [length - 0.078, tone], [length - 0.049, C.trim], [length - 0.023, tone], [length, C.pennantLight]] as const) {
        quadSide(p, c, edge(-0.09, prev), edge(0.09, prev), edge(0.09, d), edge(-0.09, d), ink, 1, hint)
        prev = d
      }
      ranges.push({ start, end: p.length / 3, flex: y => Math.max(0, (rackTop - 0.01 - y) / length) })
    }
  }
  return ranges
}

const plotFrame = localFrame(PLOT.x, PLOT.z, PLOT.yaw)
const soilY = BASE_Y + 0.063
export function pushPlotFrame(p: number[], c: number[]): void {
  for (const side of [-1, 1]) {
    const [x, z] = plotFrame(0, side * PLOT.d / 2)
    pushSlab(p, c, [x, BASE_Y + 0.042, z], [PLOT.w + 0.04, 0.084, 0.04], PLOT.yaw, C.wood)
    const [u, v] = plotFrame(side * PLOT.w / 2, 0)
    pushSlab(p, c, [u, BASE_Y + 0.042, v], [0.04, 0.084, PLOT.d - 0.04], PLOT.yaw, C.bark)
  }
}

export function pushPlotSoil(p: number[], c: number[]): void {
  pushSlab(p, c, [PLOT.x, soilY - 0.019, PLOT.z], [PLOT.w - 0.035, 0.038, PLOT.d - 0.035], PLOT.yaw, C.soilDark)
}

export function pushPlotCrops(p: number[], c: number[]): void {
  for (const row of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      const [x, z] = plotFrame(i * 0.144, row * 0.066)
      const cabbage = row < 0
      const y = soilY + (cabbage ? 0.009 : 0.043)
      for (let j = 0; j < 4; j++) {
        pushLeaf(p, c, x, y, z, j * TAU / 4 + i * 0.57, cabbage ? 0.083 : 0.05,
          cabbage ? 0.089 : 0.048, cabbage ? 0.061 : 0.081, j % 2 ? C.cabbageLeaf : C.sprout)
      }
      pushPebble(p, c, x, z, cabbage ? 0.057 : 0.046, cabbage ? 0.092 : 0.068, cabbage ? C.cabbageHead : C.flame, soilY)
    }
  }
}

function rackShadow(u: number) {
  const [x, z] = rackFrame(u, 0)
  return { x, z, radius: 0.177 }
}

export const STONE_RESIDENCE_SHADOW = {
  mid: { x: MID_TENT.x, z: MID_TENT.z, radius: 0.63 },
  small: { x: SMALL_TENT.x, z: SMALL_TENT.z, radius: 0.43 },
  plot: { x: PLOT.x, z: PLOT.z, radius: 0.37 },
  rackLeft: rackShadow(-ANNEX_RACK.width / 2),
  rackRight: rackShadow(ANNEX_RACK.width / 2),
  bench: { x: ANNEX_BENCH.x, z: ANNEX_BENCH.z, radius: 0.26 },
  jar: { x: ANNEX_JAR.x, z: ANNEX_JAR.z, radius: 0.2 },
  stump: { ...STUMP, radius: 0.17 },
}

export function pushStoneResidenceGroundPatch(p: number[], c: number[], index: number): void {
  const patch = YARD_GROUND[index]!
  pushDisc(p, c, patch.x, patch.z, patch.radius, 10, PATCH_Y + index * 0.0002, C.dirt, 1, 3 + index * 2)
}

export function buildStoneResidenceGeometry(): FinishedBuilding {
  const yard = residenceYard(STONE_FENCE)
  const { p, c, ranges, glow, tint, shadow } = yard
  pushFenceLine(p, c, YARD_FENCE, Infinity, STONE_FENCE)
  YARD_GROUND.forEach((_, i) => pushStoneResidenceGroundPatch(p, c, i))
  const mid = pushTent(p, c, MID_TENT, 'family', STONE_RESIDENCE_TENT)
  const small = pushTent(p, c, SMALL_TENT, 'mini', RESIDENCE_TENT)
  pushTentGlow(glow, tint, MID_TENT, mid, { floorY: GLOW_Y })
  pushTentGlow(glow, tint, SMALL_TENT, small, { floorY: GLOW_Y })
  pushPlotFrame(p, c)
  pushPlotSoil(p, c)
  pushPlotCrops(p, c)
  pushDryingRack(p, c)
  pushCornerBench(p, c)
  pushWaterJar(p, c)
  pushStump(p, c, STUMP)
  ranges.push(...tentSwayRanges(mid, MID_TENT), ...tentSwayRanges(small, SMALL_TENT), ...pushQuilts(p, c))
  pushSoftShadow(shadow, Object.values(STONE_RESIDENCE_SHADOW))
  return finishResidence('stone-residence', yard, [...TREES, ...ANNEX_TREES])
}
