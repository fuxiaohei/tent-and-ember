import { GLOW_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import { pushBeam, pushSlab, wrap } from '@src/game/models/kit/primitives'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import type { FinishedBuilding } from '@src/game/models/types'
import { tradeYardParts } from './tradeYard'
import { ironFrame, IRON_TENT as F, METAL as M, pushOreBasket, pushPickHead } from './ironYard'
import { ANVIL, BASKET, BENCH, COAL, FIREBRICK, FORGE, HEAT, TOOLS, YARD } from './workshopStyle'

const forge = ironFrame(FORGE), anvil = ironFrame(ANVIL), bench = ironFrame(BENCH)
const { bed, lintel } = FORGE
const { top, rail } = BENCH

export function pushHearth(p: number[], c: number[]) {
  pushSlab(p, c, forge(0, 0.042, 0), [0.443, 0.084, 0.365], FORGE.yaw, M.dark)
  for (const side of [-1, 1]) {
    pushSlab(p, c, forge(side * 0.108, (bed + 0.084) / 2, 0), [0.209, bed - 0.084, 0.348], FORGE.yaw, FIREBRICK)
  }
  pushSlab(p, c, forge(0, bed, 0.025), [0.283, 0.012, 0.28], FORGE.yaw, COAL)
}

export function pushForgeBack(p: number[], c: number[]) {
  pushSlab(p, c, forge(0, (bed + lintel) / 2, -0.133), [0.378, lintel - bed, 0.078], FORGE.yaw, FIREBRICK)
}

export function pushJamb(p: number[], c: number[], side: number) {
  const h = (lintel - bed) / 3
  for (let i = 0; i < 3; i++) {
    pushSlab(p, c, forge(side * 0.165, bed + h * (i + 0.5), 0.032), [0.074, h - 0.002, 0.253],
      FORGE.yaw, i === 1 ? M.copper : C.flag)
  }
  pushSlab(p, c, forge(side * 0.17, bed + 0.028, 0.036), [0.092, 0.06, 0.278], FORGE.yaw, M.steel)
}

/** 炉罩四片斜板向上收进烟道，顶口露出内衬。 */
export function pushHood(p: number[], c: number[]) {
  const ring = (y: number, w: number, d: number) => [forge(w, y, d), forge(-w, y, d), forge(-w, y, -d), forge(w, y, -d)]
  const base = ring(lintel, 0.226, 0.189), band = ring(lintel + 0.056, 0.226, 0.189)
  const neck = ring(0.603, 0.095, 0.086), cap = ring(0.695, 0.095, 0.086)
  const opening = ring(lintel, 0.128, 0.094)
  wrap(p, c, base, band, F.band)
  wrap(p, c, band, neck, M.steel)
  wrap(p, c, neck, cap, M.dark)
  const rim = ring(0.695, 0.115, 0.104), lip = ring(0.746, 0.115, 0.104), hole = ring(0.746, 0.072, 0.062)
  wrap(p, c, rim, lip, M.copper)
  wrap(p, c, [...opening].reverse(), ring(0.603, 0.072, 0.062).reverse(), COAL)
  wrap(p, c, ring(0.603, 0.072, 0.062).reverse(), [...hole].reverse(), COAL)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    quadSide(p, c, lip[i]!, lip[j]!, hole[j]!, hole[i]!, F.trim, 1, [0, 1, 0])
    quadSide(p, c, rim[i]!, rim[j]!, cap[j]!, cap[i]!, M.dark, 1, [0, -1, 0])
    quadSide(p, c, base[i]!, base[j]!, opening[j]!, opening[i]!, COAL, 1, [0, -1, 0])
  }
  for (const u of [-0.169, 0, 0.169]) {
    pushBeam(p, c, forge(u, lintel + 0.028, 0.184), forge(u, lintel + 0.028, 0.201), 0.018, M.dark, 6, F.trim)
  }
}

export function pushCoals(p: number[], c: number[]) {
  for (let i = -1; i <= 1; i++) {
    pushSlab(p, c, forge(i * 0.074, bed + 0.031, 0.063), [0.066, 0.05, 0.146], FORGE.yaw + i * 0.06, COAL)
  }
}
export function pushHotBars(p: number[], c: number[]) {
  for (const side of [-1, 1]) {
    pushSlab(p, c, forge(side * 0.051, bed + 0.075, 0.098), [0.053, 0.038, 0.191], FORGE.yaw, HEAT)
  }
}
export function forgeFire(name: string) {
  const flame: number[] = [], heights: number[] = [], cores: number[] = []
  pushFlame(flame, heights, cores)
  for (let i = 0; i < flame.length; i++) flame[i]! *= 0.75
  const [x, y, z] = forge(0, bed + 0.057, 0.089)
  const glow: number[] = [], tint: number[] = []
  pushGlow(glow, tint, x, z, 0.329, GLOW_Y)
  return { flame: flameGeometryOf(flame, heights, cores, `${name}-flame`), flameAt: { x, y, z },
    glow: buildingGeometryOf(glow, tint, `${name}-glow`) }
}

export function pushStump(p: number[], c: number[]) {
  pushBeam(p, c, anvil(0, 0, 0), anvil(0, ANVIL.stump, 0), 0.134, C.bark, 9, C.endGrain)
  for (const y of [0.025, 0.105]) pushBeam(p, c, anvil(0, y, 0), anvil(0, y + 0.024, 0), 0.138, M.dark, 9)
}
export function pushAnvil(p: number[], c: number[]) {
  const { face, stump, yaw } = ANVIL
  const ring = (y: number, w: number, d: number) => [anvil(w, y, d), anvil(-w, y, d), anvil(-w, y, -d), anvil(w, y, -d)]
  const foot = ring(stump + 0.033, 0.122, 0.086), waist = ring(stump + 0.082, 0.057, 0.047)
  const shoulder = ring(face - 0.068, 0.142, 0.066)
  wrap(p, c, foot, waist, M.steel)
  wrap(p, c, waist, shoulder, M.dark)
  pushSlab(p, c, anvil(0, stump + 0.0165, 0), [0.244, 0.033, 0.172], yaw, M.dark)
  pushSlab(p, c, anvil(-0.01, face - 0.04, 0), [0.31, 0.056, 0.137], yaw, M.steel)
  pushSlab(p, c, anvil(-0.01, face - 0.006, 0), [0.317, 0.012, 0.143], yaw, M.edge)
  const horn = (u: number, d: number, h: number) => [anvil(u, face, d), anvil(u, face, -d),
    anvil(u, face - h, -d), anvil(u, face - h, d)]
  const tip = horn(0.267, 0.008, 0.011)
  wrap(p, c, horn(0.144, 0.066, 0.066), tip, M.edge)
  quadSide(p, c, tip[0]!, tip[1]!, tip[2]!, tip[3]!, M.steel, 1, [Math.cos(yaw), 0, Math.sin(yaw)])
}
export function pushBillet(p: number[], c: number[]) {
  pushSlab(p, c, anvil(-0.012, ANVIL.face + 0.017, 0), [0.195, 0.034, 0.065], ANVIL.yaw + 0.21, HEAT)
}
export function pushHammer(p: number[], c: number[]) {
  const y = ANVIL.face + 0.115
  pushSlab(p, c, anvil(-0.067, y, 0), [0.115, 0.122, 0.108], ANVIL.yaw, M.dark)
  for (const side of [-1, 1]) {
    pushSlab(p, c, anvil(-0.067, y + side * 0.071, 0), [0.125, 0.02, 0.118], ANVIL.yaw, M.edge)
  }
  pushBeam(p, c, anvil(-0.067, y, -0.061), anvil(-0.067, y, 0.061), 0.024, C.woodDark, 7, F.trim)
  const handle = (s: number) => anvil(-0.067 + s * 0.306, y + s * 0.139, 0)
  pushBeam(p, c, handle(0), handle(1), 0.021, C.woodLight, 6)
  pushBeam(p, c, handle(0.61), handle(1.02), 0.029, M.grip, 7, F.trim)
  for (const t of [0.19, 0.62, 0.957]) pushBeam(p, c, handle(t), handle(t + 0.05), 0.033, F.trim, 6)
}

export function pushBenchLeg(p: number[], c: number[], side: number) {
  const x = side * 0.218
  pushSlab(p, c, bench(x, 0.062, 0), [0.054, 0.124, 0.197], BENCH.yaw, C.woodDark)
  pushBeam(p, c, bench(x, 0.1, -0.076), bench(x, rail + 0.062, -0.076), 0.024, C.wood, 6, C.endGrain)
}
export function pushBenchTop(p: number[], c: number[]) {
  pushSlab(p, c, bench(0, top - 0.026, 0), [0.535, 0.052, 0.217], BENCH.yaw, C.woodLight)
  pushSlab(p, c, bench(0, top - 0.029, 0.108), [0.54, 0.047, 0.019], BENCH.yaw, F.band)
}
export function pushRail(p: number[], c: number[]) {
  pushSlab(p, c, bench(0, rail, -0.055), [0.539, 0.068, 0.044], BENCH.yaw, C.woodDark)
  for (const x of [-0.22, 0.22]) pushSlab(p, c, bench(x, rail, -0.052), [0.046, 0.08, 0.056], BENCH.yaw, F.trim)
}
export function pushTool(p: number[], c: number[], i: number) {
  const x = (i - 1) * 0.146
  const at = (u: number, y: number, v: number) => bench(x + u, rail - 0.105 + y, 0.014 + v)
  pushBeam(p, c, at(0, -0.185, 0), at(0, 0.033, 0), 0.016, C.woodLight, 6, C.endGrain)
  pushBeam(p, c, at(0, -0.185, 0), at(0, -0.116, 0), 0.021, M.grip, 6, F.trim)
  pushBeam(p, c, at(0, 0.105, -0.056), at(0, 0.105, 0.02), 0.017, M.dark, 6, F.trim)
  pushBeam(p, c, at(0, 0.105, 0), at(0, 0.008, 0), 0.009, C.rope, 5)
  switch (TOOLS[i]) {
    case 'hammer':
      pushSlab(p, c, at(0, 0, 0), [0.116, 0.064, 0.068], BENCH.yaw, M.steel)
      for (const side of [-1, 1]) pushSlab(p, c, at(side * 0.054, 0, 0), [0.018, 0.072, 0.073], BENCH.yaw, M.edge)
      break
    case 'axe': {
      const blade = (x: number, h: number) => [at(x, 0.024, 0.021), at(x, 0.024, -0.021), at(x, -h, -0.021), at(x, -h, 0.021)]
      const eye = blade(-0.04, 0.028), edge = blade(0.067, 0.087), bevel = blade(0.05, 0.076)
      wrap(p, c, eye, bevel, M.steel)
      wrap(p, c, bevel, edge, M.edge)
      const dx = Math.cos(BENCH.yaw), dz = Math.sin(BENCH.yaw)
      quadSide(p, c, eye[0]!, eye[1]!, eye[2]!, eye[3]!, M.dark, 1, [-dx, 0, -dz])
      quadSide(p, c, edge[0]!, edge[1]!, edge[2]!, edge[3]!, M.edge, 1, [dx, 0, dz])
      break
    }
    case 'pick':
      pushPickHead(p, c, (u, y, v) => at(u * 0.337, y * 0.38, v * 0.45))
      break
  }
}
export function pushIngot(p: number[], c: number[], i: number) {
  pushSlab(p, c, bench(-0.136 + 0.133 * i, top + 0.023, 0.04), [0.111, 0.046, 0.081], BENCH.yaw, i === 1 ? M.steel : M.edge)
}
export const WORKSHOP_SHADOW = {
  tent: { ...YARD.tent, radius: 0.858 }, forge: { ...FORGE, radius: 0.505 },
  anvil: { ...ANVIL, radius: 0.334 }, bench: { ...BENCH, radius: 0.438 }, basket: { ...BASKET, radius: 0.278 },
}
export function buildWorkshopGeometry(): FinishedBuilding {
  const { p, c, finish } = tradeYardParts(YARD, false)
  pushHearth(p, c)
  pushForgeBack(p, c)
  for (const side of [-1, 1]) {
    pushJamb(p, c, side)
    pushBenchLeg(p, c, side)
  }
  pushHood(p, c)
  pushCoals(p, c)
  pushHotBars(p, c)
  pushStump(p, c)
  pushAnvil(p, c)
  pushBillet(p, c)
  pushHammer(p, c)
  pushBenchTop(p, c)
  pushRail(p, c)
  TOOLS.forEach((_, i) => pushTool(p, c, i))
  for (let i = 0; i < 3; i++) pushIngot(p, c, i)
  pushOreBasket(p, c, BASKET)
  return { parts: { ...finish(Object.values(WORKSHOP_SHADOW)), ...forgeFire(YARD.name) }, flags: [], trees: YARD.trees }
}
