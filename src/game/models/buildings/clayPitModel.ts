import { BASE_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { localFrame, polarPoint, TAU, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { cap, pushBeam, pushPebble, pushSlab, wrap } from '@src/game/models/kit/primitives'
import { CLAY_COLORS, CLAY_WET } from '@src/game/models/nature/depositModel'
import type { FinishedBuilding } from '@src/game/models/types'
import { tradeYardParts } from './tradeYard'
import { GLAZE, pushRawBrick } from './clayYard'
import { BASKETS, CLUMPS, EDGE, PILE, RACK, SHELVES, STEEL, YARD } from './clayPitStyle'

export function pushClayBank(p: number[], c: number[]) {
  const place = localFrame(PILE.x, PILE.z, PILE.yaw)
  const layer = (r: number, h: number) => Array.from({ length: 10 }, (_, i): Vec3 => {
    const a = i * TAU / 10, scale = r * (0.92 + wobble(i, 19) * 0.16)
    const [x, z] = place(Math.cos(a) * scale, Math.min(0.44, Math.sin(a)) * scale)
    return [x, BASE_Y + h * (0.935 + 0.13 * wobble(i, 21)), z]
  })
  const base = layer(0.237, 0), seam = layer(0.225, 0.098), lip = layer(0.213, 0.137), crown = layer(0.162, 0.215)
  wrap(p, c, base, seam, CLAY_WET)
  wrap(p, c, seam, lip, CLAY_COLORS[3]!)
  wrap(p, c, lip, crown, CLAY_COLORS[0]!)
  cap(p, c, crown, [PILE.x, BASE_Y + 0.242, PILE.z], CLAY_COLORS[2]!)
}

export function pushClump(p: number[], c: number[], i: number) {
  const [x, z, r] = CLUMPS[i]!
  pushPebble(p, c, x, z, r, r * 1.31, CLAY_COLORS[(i + 1) % 4]!, BASE_Y)
}

/** 铲刃埋在土层的切面前，D 形握把顺着柄的斜度展开。 */
export function pushShovel(p: number[], c: number[]) {
  const place = localFrame(PILE.x, PILE.z, PILE.yaw)
  const at = (u: number, h: number, depth = 0): Vec3 => {
    const [x, z] = place(u - 0.38 * h + 0.072, 0.098 - 0.108 * h + depth)
    return [x, BASE_Y + h, z]
  }
  const edge = (h: number, w: number) => [at(w, h, 0.015), at(-w, h, 0.015), at(-w, h, -0.016), at(w, h, -0.016)]
  const toe = edge(0.083, 0.034), bevel = edge(0.165, 0.086), top = edge(0.298, 0.079)
  wrap(p, c, toe, bevel, EDGE)
  wrap(p, c, bevel, top, STEEL)
  cap(p, c, top, at(0, 0.307), EDGE)
  pushBeam(p, c, at(0, 0.291), at(0, 0.568), 0.024, C.woodLight, 7)
  pushBeam(p, c, at(0, 0.251), at(0, 0.337), 0.031, STEEL, 7)
  for (const side of [-1, 1]) pushBeam(p, c, at(0, 0.551), at(side * 0.073, 0.666), 0.018, GLAZE, 6)
  for (const h of [0.327, 0.541]) pushBeam(p, c, at(0, h), at(0, h + 0.022), 0.033, C.pennantLight, 7)
  pushBeam(p, c, at(-0.098, 0.666), at(0.098, 0.666), 0.032, GLAZE, 8, C.pennantLight)
}

const rack = localFrame(RACK.x, RACK.z, RACK.yaw)
export function pushRackFrame(p: number[], c: number[]) {
  for (const side of [-1, 1]) {
    const [x, z] = rack(side * 0.206, 0)
    pushSlab(p, c, [x, BASE_Y + 0.023, z], [0.08, 0.046, 0.231], RACK.yaw, C.woodDark)
    pushBeam(p, c, [x, BASE_Y, z], [x, BASE_Y + 0.424, z], 0.032, C.wood, 6, C.endGrain)
    pushBeam(p, c, [x, BASE_Y + 0.36, z], [x, BASE_Y + 0.396, z], 0.036, GLAZE, 6)
  }
}

export function pushShelf(p: number[], c: number[], level: number) {
  const y = BASE_Y + level
  pushSlab(p, c, [RACK.x, y - 0.017, RACK.z], [0.478, 0.034, 0.19], RACK.yaw, C.woodLight)
  for (const side of [-1, 1]) {
    const [x, z] = rack(0, side * 0.094)
    pushSlab(p, c, [x, y - 0.023, z], [0.485, 0.052, 0.021], RACK.yaw, GLAZE)
    for (const u of [-0.21, 0.21]) {
      const [ax, az] = rack(u, side * 0.1), [bx, bz] = rack(u, side * 0.114)
      pushBeam(p, c, [ax, y - 0.021, az], [bx, y - 0.021, bz], 0.013, C.woodDark, 5, C.pennantLight)
    }
  }
}

export function pushBasket(p: number[], c: number[], spot: typeof BASKETS[number]) {
  const { x, z, radius: r } = spot
  const ring = (h: number, size: number) => Array.from({ length: 9 }, (_, i) =>
    polarPoint(x, z, size * r, i * TAU / 9, BASE_Y + h * r))
  const foot = ring(0, 0.7), belly = ring(0.49, 1), rim = ring(1.04, 0.93), lip = ring(1.23, 0.98)
  wrap(p, c, foot, belly, C.woodLight)
  wrap(p, c, belly, rim, C.endGrain)
  wrap(p, c, rim, lip, GLAZE)
  cap(p, c, lip, [x, BASE_Y + r * 1.16, z], CLAY_WET)
  for (const side of [-1, 1]) {
    const arc = (v: number, h: number): Vec3 => [x + side * r * 0.89, BASE_Y + h * r, z + v * r]
    pushBeam(p, c, arc(-0.33, 1.12), arc(0, 1.63), 0.011, C.woodDark, 5)
    pushBeam(p, c, arc(0, 1.63), arc(0.33, 1.12), 0.011, C.woodDark, 5)
    pushPebble(p, c, x + side * r * 0.36, z, r * 0.49, r * (side < 0 ? 0.53 : 0.39),
      CLAY_COLORS[side < 0 ? 1 : 3]!, BASE_Y + r * 1.15)
  }
}

export const CLAY_PIT_SHADOW = {
  tent: { ...YARD.tent, radius: 0.94 }, pile: { ...PILE, radius: 0.5 }, rack: { ...RACK, radius: 0.448 },
  baskets: BASKETS.map(b => ({ ...b, radius: b.radius * 2.2 })),
}

export function buildClayPitGeometry(): FinishedBuilding {
  const { p, c, finish } = tradeYardParts(YARD, false)
  pushClayBank(p, c)
  CLUMPS.forEach((_, i) => pushClump(p, c, i))
  pushShovel(p, c)
  pushRackFrame(p, c)
  for (const level of SHELVES) {
    pushShelf(p, c, level)
    for (let i = 0; i < 3; i++) pushRawBrick(p, c, RACK, level, i)
  }
  BASKETS.forEach(b => pushBasket(p, c, b))
  const s = CLAY_PIT_SHADOW
  return { parts: finish([s.tent, s.pile, s.rack, ...s.baskets]), flags: [], trees: YARD.trees }
}
