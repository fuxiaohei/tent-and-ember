import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE as C } from '@src/game/models/kit/palette'
import { cap, pushBeam, pushDisc, pushPebble, pushSlab, wrap } from '@src/game/models/kit/primitives'
import { buildingGeometryOf, localFrame, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  BLOCKS, BOULDER, CART, CHIPS, FENCE, FENCE_TONE, PATCHES, QUARRY_TENT, STACK, STONE as S, TENT, TREES,
  type BlockSpot,
} from './quarryStyle'

export function stoneFrame(spot: { x: number; z: number; yaw: number }) {
  const place = localFrame(spot.x, spot.z, spot.yaw)
  return (u: number, y: number, v: number): Vec3 => {
    const [x, z] = place(u, v)
    return [x, BASE_Y + y, z]
  }
}

/** 方石顶缘收一圈亮斜面，码紧后仍能分清层次。 */
export function pushHewnBlock(p: number[], c: number[], block: BlockSpot, i: number): void {
  const { w, d, h, y } = block
  const at = stoneFrame({ ...block, yaw: block.yaw + (wobble(i, 17) - 0.5) * 0.026 })
  const ring = (level: number, inset: number) => {
    const a = w / 2 - inset, b = d / 2 - inset
    return [at(a, level, b), at(-a, level, b), at(-a, level, -b), at(a, level, -b)]
  }
  const shoulder = ring(y + h - 0.015, 0), top = ring(y + h, 0.014)
  wrap(p, c, ring(y, 0), shoulder, i % 3 === 1 ? S.shade : S.face)
  wrap(p, c, shoulder, top, S.cut)
  cap(p, c, top, at(0, y + h, 0), S.cut)
  if (y > 0) cap(p, c, ring(y, 0), at(0, y, 0), S.root, [0, -1, 0])
}

const rock = stoneFrame(BOULDER)
const H = BOULDER.height
export function pushBoulder(p: number[], c: number[]): void {
  for (const side of [-1, 1]) {
    const outline = [[0.008, 0.13], [0.004, 0.025], [0.034, -0.04], [0.016, -0.15],
      [0.15, -0.135], [0.228, -0.05], [0.216, 0.085], [0.127, 0.168]] as const
    const ring = (scale: number, y: number) => outline.map(([u, v], i) =>
      rock(side * (u * scale + (1 - scale) * 0.08), y * (i < 4 ? 1 : 0.91 + wobble(i, side) * 0.12), v * scale))
    const top = ring(0.68, H), belt = ring(1, H * 0.56)
    const base = ring(0.96, 0)
    if (side < 0) { base.reverse(); belt.reverse(); top.reverse() }
    wrap(p, c, base, belt, S.root)
    wrap(p, c, belt, top, S.shade)
    cap(p, c, top, rock(side * 0.09, H * 1.025, 0), side < 0 ? S.face : S.cut)
  }
}

export function pushWedges(p: number[], c: number[]): void {
  for (const z of [-0.064, 0.058]) {
    pushSlab(p, c, rock(0, H - 0.004, z), [0.043, 0.076, 0.025], BOULDER.yaw, S.iron, -0.15)
    pushSlab(p, c, rock(0, H + 0.031, z), [0.05, 0.014, 0.035], BOULDER.yaw, C.pennant)
  }
}

/** 镐尖吃进左半块岩石，镐背向上，柄末包红皮。 */
export function pushPick(p: number[], c: number[]): void {
  const handle = (t: number) => rock(-0.124 + 0.348 * t, H + 0.174 + 0.241 * t, 0)
  pushBeam(p, c, handle(-0.08), handle(1), 0.026, C.woodLight, 7, C.endGrain)
  pushBeam(p, c, handle(0.65), handle(1.02), 0.034, C.flag, 7, C.flagLight)
  for (const t of [0.13, 0.65, 0.96]) pushBeam(p, c, handle(t), handle(t + 0.048), 0.036, C.pennantLight, 7)
  const section = (x: number, y: number, r: number) => [
    rock(x + r, H + y, r), rock(x - r, H + y, r), rock(x - r, H + y, -r), rock(x + r, H + y, -r),
  ]
  const edge = section(-0.09, -0.018, 0.008), neck = section(-0.14, 0.062, 0.03)
  const eye = section(-0.124, 0.174, 0.046), back = section(-0.066, 0.264, 0.039)
  wrap(p, c, edge, neck, S.cut)
  wrap(p, c, neck, eye, S.iron)
  wrap(p, c, eye, back, S.iron)
  cap(p, c, back, rock(0.031, H + 0.311, 0), S.face)
  pushBeam(p, c, rock(-0.124, H + 0.174, -0.05), rock(-0.124, H + 0.174, 0.05), 0.023, C.woodDark, 7, C.pennantLight)
}

const cart = stoneFrame(CART)
export function pushCartBase(p: number[], c: number[]): void {
  for (const side of [-1, 1]) {
    const v = side * 0.067
    pushBeam(p, c, cart(-0.136, 0.101, v), cart(0.274, 0.12, v), 0.016, C.woodDark, 5, C.endGrain)
    pushSlab(p, c, cart(0.09, 0.048, v), [0.03, 0.096, 0.03], CART.yaw, C.bark)
    const wheel = (z: number) => cart(-0.072, 0.084, side * z)
    pushBeam(p, c, wheel(0.103), wheel(0.141), 0.084, S.iron, 10, C.woodLight)
    for (let i = 0; i < 5; i++) {
      const angle = i * 2 * Math.PI / 5
      const rim = cart(-0.072 + Math.cos(angle) * 0.071, 0.084 + Math.sin(angle) * 0.071, side * 0.142)
      pushBeam(p, c, wheel(0.142), rim, 0.008, C.woodDark, 4)
    }
    pushBeam(p, c, wheel(0.141), wheel(0.154), 0.032, C.woodDark, 7, C.pennant)
  }
  pushBeam(p, c, cart(-0.072, 0.084, -0.11), cart(-0.072, 0.084, 0.11), 0.019, C.bark)
  pushSlab(p, c, cart(0, 0.12, 0), [0.29, 0.028, 0.2], CART.yaw, C.woodDark)
}

export function pushCartSides(p: number[], c: number[]): void {
  for (const side of [-1, 1]) {
    pushSlab(p, c, cart(0, 0.169, side * 0.096), [0.306, 0.09, 0.017], CART.yaw, C.woodLight, side * 0.15)
    pushSlab(p, c, cart(side * 0.14, 0.169, 0), [0.018, 0.09, 0.196], CART.yaw, C.wood)
    for (const u of [-0.115, 0.115]) {
      pushSlab(p, c, cart(u, 0.17, side * 0.105), [0.025, 0.105, 0.014], CART.yaw, QUARRY_TENT.band, side * 0.15)
      pushBeam(p, c, cart(u, 0.19, side * 0.11), cart(u, 0.19, side * 0.121), 0.009, C.woodDark, 5, C.pennantLight)
    }
  }
}

export const CART_ROCKS = [[-0.078, 0.165, 0.016, 0.08], [0.021, 0.176, -0.02, 0.074],
  [0.084, 0.17, 0.03, 0.055], [-0.036, 0.216, 0.008, 0.059]] as const
export function pushCartRock(p: number[], c: number[], i: number): void {
  const [u, h, v, r] = CART_ROCKS[i]!
  const [x, y, z] = cart(u, h, v)
  pushPebble(p, c, x, z, r, r * 1.26, i % 2 ? S.cut : S.shade, y)
}

export function pushChip(p: number[], c: number[], chip: readonly [number, number, number], i: number): void {
  const [x, z, r] = chip
  pushPebble(p, c, x, z, r, r * 0.91, [S.face, S.root, S.cut][i % 3]!, PATCH_Y + 0.002)
}
export function pushQuarryPatch(p: number[], c: number[], i: number): void {
  const { x, z, radius } = PATCHES[i]!
  pushDisc(p, c, x, z, radius, 11, PATCH_Y + i * 0.0001, C.dirt, 1, i + 3)
}
export const QUARRY_SHADOW = {
  tent: { ...TENT, radius: 0.97 }, stack: { ...STACK, radius: 0.44 },
  boulder: { ...BOULDER, radius: 0.483 }, cart: { ...CART, radius: 0.36 },
}

export function pushQuarryYard(p: number[], c: number[]): void {
  pushFence(p, c, FENCE, FENCE_TONE)
  PATCHES.forEach((_, i) => pushQuarryPatch(p, c, i))
  BLOCKS.forEach((block, i) => pushHewnBlock(p, c, block, i))
  pushBoulder(p, c)
  pushWedges(p, c)
  pushPick(p, c)
  pushCartBase(p, c)
  pushCartSides(p, c)
  CART_ROCKS.forEach((_, i) => pushCartRock(p, c, i))
  CHIPS.forEach((chip, i) => pushChip(p, c, chip, i))
}

export function quarryYard(fabric = QUARRY_TENT) {
  const p: number[] = [], c: number[] = [], shadow: number[] = []
  const tent = pushTent(p, c, TENT, 'quarry', fabric)
  pushQuarryYard(p, c)
  pushSoftShadow(shadow, Object.values(QUARRY_SHADOW))
  return { p, c, shadow, tent }
}

export function finishQuarry(name: string, { p, c, shadow, tent }: ReturnType<typeof quarryYard>) {
  const glow: number[] = [], light: number[] = []
  pushTentGlow(glow, light, TENT, tent, { floorY: GLOW_Y })
  return {
    body: buildingGeometryOf(p, c, `${name}-body`, tentSwayRanges(tent, TENT)),
    shadow: buildingGeometryOf(shadow, [], `${name}-shadow`),
    doorGlow: buildingGeometryOf(glow, light, `${name}-door-glow`),
  }
}

export function buildQuarryGeometry(): FinishedBuilding {
  return { parts: finishQuarry('quarry', quarryYard()), flags: [], trees: TREES }
}
