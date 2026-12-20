/** 两格大营：主院沿用基础营地，附属院有小帐、果摊、草垛和未点火的石塘。 */
import type { FinishedBuilding } from '@src/game/models/types'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { pushBeam, pushLog, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { quadSide, tri } from '@src/game/models/kit/light'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { localFrame, TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { campYard, finishCampYard, pushFireRing } from './campModel'
import { BASE_FENCE_TONE, BASE_TREES, TURQUOISE } from './campStyle'
import {
  ANNEX_FABRIC, ANNEX_VARIANT, HAY, HEARTH2, HEARTH2_LOGS, LINES, PEBBLES, STALL, TENT2, TREES,
} from './grandCampStyle'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'

/** 一束麦秸：垛脚披开，腰间扎绳，穗端剪成高低错落的一圈。 */
export function pushHayStack(positions: number[], colors: number[]): void {
  const at = (i: number, r: number, y: number): Vec3 => {
    const a = HAY.yaw + i * TAU / 12
    return [HAY.x + r * Math.cos(a), BASE_Y + y, HAY.z + r * Math.sin(a)]
  }
  for (let i = 0; i < 12; i++) {
    const angle = HAY.yaw + i * TAU / 12
    const hint: Vec3 = [Math.cos(angle), 0, Math.sin(angle)]
    const straw = i % 3 === 0 ? C.wheatEarDark : C.wheatEar
    const peak = at(i + 0.5, 0.087, 0.28 + (i % 3) * 0.016)
    if (i % 2 === 0) {
      pushBeam(positions, colors, at(i + 0.5, 0.195, 0), at(i + 0.5, 0.107, 0.15), 0.009, C.pennantLight, 4)
      pushBeam(positions, colors, at(i + 0.5, 0.077, 0.2), at(i + 0.5, 0.103, 0.325), 0.01, C.wheatEar, 5, C.trim)
    }
    const foot = at(i + 0.5, 0.182, 0)
    const waist = at(i + 0.5, 0.088, 0.19)
    for (const j of [i, i + 1]) {
      quadSide(positions, colors, at(j, 0.155, 0), foot, waist, at(j, 0.08, 0.19), straw, 1, hint)
      quadSide(positions, colors, at(j, 0.08, 0.19), waist, peak, at(j, 0.079, 0.256), C.pennantLight, 1, hint)
      tri(positions, colors, peak, at(j, 0.079, 0.256), at(0, 0, 0.28), C.wheatEar, 1, [0, 1, 0])
    }
  }
  pushBeam(positions, colors, at(0, 0, 0.159), at(0, 0, 0.194), 0.109, C.rope, 12, C.woodLight)
}

const stallFrame = localFrame(STALL.x, STALL.z, STALL.yaw)
function stallPoint(x: number, y: number, z: number): Vec3 {
  const [px, pz] = stallFrame(x, z)
  return [px, BASE_Y + y, pz]
}

/** 果筐伸到檐外，俯视能看清红、黄、青三排果子。 */
export function pushStallFrame(positions: number[], colors: number[]): void {
  const at = stallPoint
  for (const x of [-0.18, 0.18]) {
    for (const z of [-0.105, 0.09]) {
      pushBeam(positions, colors, at(x, 0, z), at(x, 0.323, z), 0.019, C.woodDark, 6, C.endGrain)
    }
    pushBeam(positions, colors, at(x, 0.332, -0.135), at(x, 0.332, 0.135), 0.018, C.wood, 5, C.endGrain)
  }
  pushSlab(positions, colors, at(0, 0.058, 0.115), [0.33, 0.116, 0.184], STALL.yaw, C.wood)
  pushSlab(positions, colors, at(0, 0.113, 0.115), [0.36, 0.036, 0.2], STALL.yaw, C.woodLight)
  pushSlab(positions, colors, at(0, 0.134, 0.213), [0.36, 0.044, 0.016], STALL.yaw, C.wood)
  for (const [i, tone] of [C.fruit, C.pennant, C.sprout].entries()) {
    for (const [dx, z, y] of [[-0.021, 0.173, 0.128], [0.022, 0.122, 0.128], [0.012, 0.166, 0.164]] as const) {
      const [px, py, pz] = at((i - 1) * 0.105 + dx, y, z)
      pushPebble(positions, colors, px, pz, 0.041, 0.058, tone, py)
    }
    const x = (i - 1) * 0.105 + 0.012
    const stem = at(x, 0.216, 0.166)
    pushBeam(positions, colors, stem, at(x, 0.237, 0.166), 0.005, C.bark, 4)
    const side = i === 1 ? -1 : 1
    const tip = at(x + side * 0.046, 0.247, 0.158)
    quadSide(positions, colors, stem, at(x + side * 0.015, 0.237, 0.147), tip,
      at(x + side * 0.015, 0.226, 0.181), C.cropDark, 1, [0, 1, 0])
  }
}

/** 拼布棚的前后两檐有圆瓣垂边。 */
export function pushStallRoof(positions: number[], colors: number[]): void {
  const at = stallPoint
  pushBeam(positions, colors, at(-0.25, 0.406, 0), at(0.25, 0.406, 0), 0.018, C.wood, 6, C.endGrain)
  for (const x of [-0.18, 0.18]) {
    pushBeam(positions, colors, at(x, 0.323, 0), at(x, 0.406, 0), 0.015, C.wood, 5)
  }
  for (const side of [-1, 1]) {
    const hint: Vec3 = [-side * Math.sin(STALL.yaw), 0, side * Math.cos(STALL.yaw)]
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 0.094
      const ink = i % 2 === 0 ? TURQUOISE : ANNEX_FABRIC.canvas
      const edge = (dx: number, y: number) => at(x + dx, y, side * 0.15)
      const left = edge(-0.047, 0.34)
      const right = edge(0.047, 0.34)
      quadSide(positions, colors, left, right, at(x + 0.047, 0.426, 0), at(x - 0.047, 0.426, 0), ink, 1, [0, 1, 0])
      const hem = [left, edge(-0.047, 0.307), edge(-0.03, 0.287), edge(0, 0.28), edge(0.03, 0.287), edge(0.047, 0.307), right]
      for (let j = 1; j < hem.length; j++) {
        tri(positions, colors, edge(0, 0.34), hem[j - 1]!, hem[j]!, ink, 1, hint)
      }
    }
  }
}

/** 石塘旁两根并排，一根骑在上面。 */
export function pushHearthLogs(positions: number[], colors: number[]): void {
  for (const side of [-1, 1]) {
    const y = BASE_Y + (side === 1 ? 0.036 : 0)
    pushBeam(positions, colors, [HEARTH2.x - 0.093, y, HEARTH2.z + side * 0.062],
      [HEARTH2.x + 0.093, y, HEARTH2.z - side * 0.062], 0.018, C.bark, 5, C.endGrain)
  }
  const at = localFrame(HEARTH2_LOGS.x, HEARTH2_LOGS.z, HEARTH2_LOGS.yaw)
  for (const offset of [-0.03, 0.03, 0]) {
    const y = BASE_Y + (offset === 0 ? 0.078 : 0.026)
    const [x, z] = at(-0.123, offset)
    const [tx, tz] = at(0.123, offset)
    pushLog(positions, colors, [x, y, z], [tx, y, tz], 0.029, 7, offset === 0 ? C.wood : C.bark, true)
  }
}

export function pushYardPebble(positions: number[], colors: number[], index: number): void {
  const { x, z, size } = PEBBLES[index]!
  pushPebble(positions, colors, x, z, size, 0.022, C.stoneCut, PATCH_Y + 0.002)
}

export function pushYardPebbles(positions: number[], colors: number[]): void {
  PEBBLES.forEach((_, i) => pushYardPebble(positions, colors, i))
}

export function pushAnnexShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    { x: TENT2.x, z: TENT2.z, radius: 0.85 },
    { x: STALL.x, z: STALL.z, radius: 0.5 },
    { x: HAY.x, z: HAY.z, radius: 0.3 },
    { x: HEARTH2.x, z: HEARTH2.z, radius: 0.3 },
  ])
}

export function buildGrandCampGeometry(): FinishedBuilding {
  const yard = campYard()
  const { bodyPositions: positions, bodyColors: colors } = yard
  const annex = pushTent(positions, colors, TENT2, ANNEX_VARIANT, ANNEX_FABRIC)
  yard.sway.push(...tentSwayRanges(annex, TENT2))
  pushTentGlow(yard.doorGlowPositions, yard.doorGlowColors, TENT2, annex, { floorY: GLOW_Y })
  for (const line of LINES) pushFenceLine(positions, colors, line, Infinity, BASE_FENCE_TONE)
  pushHayStack(positions, colors)
  pushStallFrame(positions, colors)
  pushStallRoof(positions, colors)
  pushFireRing(positions, colors, HEARTH2)
  pushHearthLogs(positions, colors)
  pushYardPebbles(positions, colors)
  pushAnnexShadow(yard.shadowPositions)
  return finishCampYard(yard, 'grand-camp', [...BASE_TREES, ...TREES])
}
