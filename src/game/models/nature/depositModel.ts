/** 湖边的黏土滩与石滩上的铁矿脉，整格随落点朝向旋转。 */
import { Color } from 'three/webgpu'
import type { DepositPlacement } from '@src/game/core/hex/deposits'
import { mulberry32 } from '@src/game/core/random'
import { localFrame, TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { makeShading } from '@src/game/models/kit/light'
import { PALETTE, PATCH_Y } from '@src/game/models/kit/palette'
import { pushPebble } from '@src/game/models/kit/primitives'
import { pushShadowDisc } from '@src/game/models/kit/shadow'
import { SHADOW_LAYER_Y } from '@src/game/models/layers'
import { ROCK_SHADOW_OPACITY, pushTintedRock } from './rockModel'

export const DEPOSIT_SHADOW_COLOR = '#523c2e'
export const DEPOSIT_SHADOW_OPACITY = ROCK_SHADOW_OPACITY

/** 采土场、砖窑与村民手中的土块共用。 */
export const CLAY_COLORS: readonly Color[] = ['#c1703f', '#d2844c', '#db9759', '#e7ad72'].map(
  (hex) => new Color(hex),
)
export const CLAY_WET = new Color('#9a603f')
export const CLAY_LUMP_COLORS: readonly [Color, Color] = [CLAY_COLORS[0]!, CLAY_WET]
const CLAY_TOP = new Color('#f0c084')
const CLAY_CRACK = new Color('#6b4430')
const SILT = new Color('#84a89a')
const GLINT = new Color('#d8ddbe')

/** 采矿场、工坊与村民手里的矿石共用，灰铁和锈色交替。 */
export const IRON_COLORS: readonly Color[] = ['#6b7480', '#b04f28', '#7a8490', '#cf6a34'].map(
  (hex) => new Color(hex),
)
const HOST = new Color('#434c5c')
const STEEL = new Color('#9fb0bd')
const OXIDE = new Color('#f09a4c')
const { tri, quadSide } = makeShading(0.6, 0.46)
const UP: Vec3 = [0, 1, 0]
const BASE_Y = SHADOW_LAYER_Y + 0.002

/** 相邻两根棱之间的分层断面，从底向上逐层相接。 */
function pushStrata(
  positions: number[], colors: number[], a: readonly Vec3[], b: readonly Vec3[],
  inks: readonly Color[], cx: number, cz: number,
): void {
  const [x, , z] = a[0]!
  const hint: Vec3 = [x - cx, 0, z - cz]
  for (const [j, ink] of inks.entries()) {
    quadSide(positions, colors, a[j]!, b[j]!, b[j + 1]!, a[j + 1]!, ink, 1, hint)
  }
}

/** 滩面、湿泥与洼地各自闭合，边界上的两个扇面共用同一个起伏点。 */
function pushClay(positions: number[], colors: number[], deposit: DepositPlacement): void {
  const { x, z, yaw, scale, variant } = deposit
  const rng = mulberry32(variant)
  const frame = localFrame(x, z, yaw)
  const at = (u: number, v: number, y: number): Vec3 => {
    const [px, pz] = frame(u * scale, v * scale)
    return [px, y, pz]
  }
  const patch = (u: number, v: number, rx: number, rz: number, y: number, tone: Color) => {
    const center = at(u, v, y)
    const rim: Vec3[] = []
    for (let i = 0; i < 14; i++) {
      const a = TAU * i / 14
      const r = 0.79 + rng() * 0.23
      rim.push(at(u + Math.cos(a) * rx * r, v + Math.sin(a) * rz * r, y))
    }
    for (let i = 0; i < rim.length; i++) {
      tri(positions, colors, center, rim[i]!, rim[(i + 1) % rim.length]!, tone, 0.97, UP)
    }
  }
  patch(0, 0, 1.57, 1.34, PATCH_Y, CLAY_COLORS[1]!)
  patch(0.04, 0.03, 1.24, 1.08, PATCH_Y + 0.001, CLAY_WET)
  patch(0.61, 0.22, 0.48, 0.36, BASE_Y, SILT)
  for (const [u, v, w] of [[0.6, 0.36, 0.24], [0.82, 0.22, 0.16]] as const) {
    const y = BASE_Y + 0.001
    tri(positions, colors, at(u - w / 2, v, y), at(u, v - 0.035, y), at(u + w / 2, v, y), GLINT, 1, UP)
  }

  // 裂口只留在干岸，三个尖头从同一个折点向外变细。
  for (const a of [1.46, 2.72, 4.78, 5.76]) {
    const y = BASE_Y - 0.001
    const point = (angle: number, r: number) => at(Math.cos(angle) * r, Math.sin(angle) * r * 0.85, y)
    const l = point(a - 0.023, 1.13)
    const r = point(a + 0.023, 1.13)
    for (const tip of [point(a - 0.1, 0.83), point(a - 0.06, 1.38), point(a + 0.16, 1.22)]) {
      tri(positions, colors, l, r, tip, CLAY_CRACK, 1, UP)
    }
  }

  // 水蚀的断面：暗湿的底脚、浅色夹层和晒干的平顶。
  const mound = (u: number, v: number, radius: number, height: number, tone: Color) => {
    const top = at(u, v, BASE_Y + height * scale)
    const ribs: Vec3[][] = []
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8
      const r = radius * (0.78 + rng() * 0.31)
      const h = height * scale * (0.68 + 0.24 * rng())
      const p = (s: number, t: number) => at(u + s * r * Math.cos(a), v + s * r * Math.sin(a), BASE_Y + t * h)
      const layer = 0.43 + 0.16 * Math.cos(a)
      ribs.push([p(1, 0), p(0.82, layer), p(0.78, layer + rng() * 0.13), p(0.51, 1)])
    }
    const strata = [CLAY_COLORS[0]!, CLAY_TOP, tone]
    for (let i = 0; i < ribs.length; i++) {
      const a = ribs[i]!
      const b = ribs[(i + 1) % ribs.length]!
      pushStrata(positions, colors, a, b, strata, top[0], top[2])
      tri(positions, colors, a[3]!, b[3]!, top, tone, 1.08, UP)
    }
  }
  mound(-0.38, -0.1, 0.72, 0.55, CLAY_COLORS[2]!)
  mound(0.24, -0.52, 0.44, 0.31, CLAY_COLORS[1]!)
  mound(-0.13, 0.47, 0.41, 0.25, CLAY_COLORS[3]!)
  for (const [u, v, r] of [[-1, 0.36, 0.16], [-0.84, 0.58, 0.09], [0.49, 0.75, 0.12], [0.73, -0.57, 0.16]] as const) {
    const [px, y, pz] = at(u, v, BASE_Y)
    pushPebble(positions, colors, px, pz, r * scale, r * scale * 0.76, CLAY_COLORS[1]!, y)
  }
  for (const [u, v] of [[0.97, -0.1], [0.24, 0.74]] as const) {
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4
      const dx = Math.cos(a)
      const dz = Math.sin(a)
      const tip = at(u + dx * 0.16, v + dz * 0.16, BASE_Y + scale * (0.15 + rng() * 0.18))
      const left = at(u - dz * 0.06, v + dx * 0.06, BASE_Y)
      const right = at(u + dz * 0.06, v - dx * 0.06, BASE_Y)
      tri(positions, colors, left, right, tip, i % 2 ? PALETTE.sproutDark : PALETTE.crop, 1, UP)
    }
  }
}

/** 铁矿的露头：错开的断面沿同一方向倾斜，铁锈带嵌在岩体中间。 */
export function pushIronVein(positions: number[], colors: number[],
  deposit: Pick<DepositPlacement, 'x' | 'z' | 'scale' | 'yaw' | 'variant'>, snow: number): void {
  const { x, z, scale, yaw, variant } = deposit
  const rng = mulberry32(variant)
  const frame = localFrame(x, z, yaw)
  const cap = STEEL.clone().lerp(PALETTE.snow, snow * 0.9)
  const lip = IRON_COLORS[2]!.clone().lerp(PALETTE.snow, snow * 0.55)
  const veins = [OXIDE, IRON_COLORS[3]!, HOST, HOST, IRON_COLORS[1]!, OXIDE]
  const slab = (u: number, v: number, radius: number, height: number) => {
    const [cx, cz] = frame(u * scale, v * scale)
    const phase = rng() * TAU
    const ribs: Vec3[][] = []
    for (let i = 0; i < veins.length; i++) {
      const a = phase + i * TAU / veins.length
      const r = radius * (0.74 + rng() * 0.34)
      const h = height * (0.72 + 0.24 * Math.cos(a) + rng() * 0.22)
      const p = (s: number, t: number): Vec3 => {
        const [px, pz] = frame((u + r * s * Math.cos(a) + h * t * 0.16) * scale, (v + r * s * Math.sin(a)) * scale)
        return [px, BASE_Y + h * t * scale, pz]
      }
      const seam = 0.3 + 0.21 * Math.sin(a) + rng() * 0.16
      const width = i % 2 === 0 ? 0.16 + rng() * 0.19 : rng() * 0.045
      ribs.push([p(1, 0), p(0.88, seam), p(0.86, Math.min(0.78, seam + width)), p(0.69, 0.85), p(0.49, 1)])
    }
    for (let i = 0; i < ribs.length; i++) {
      const a = ribs[i]!
      const b = ribs[(i + 1) % ribs.length]!
      pushStrata(positions, colors, a, b, [HOST, veins[i]!, IRON_COLORS[0]!, lip], cx, cz)
      if (i > 0 && i < ribs.length - 1) tri(positions, colors, ribs[0]![4]!, a[4]!, b[4]!, cap, 1, UP)
    }
  }
  slab(-0.14, -0.12, 0.4, 0.56)
  slab(0.23, -0.17, 0.32, 0.36)
  slab(0.13, 0.23, 0.34, 0.26)
  slab(-0.31, 0.18, 0.24, 0.19)
  for (const [u, v, size, tone] of [
    [-0.48, -0.23, 0.27, HOST], [0.05, -0.47, 0.21, IRON_COLORS[1]!],
    [0.46, 0.12, 0.26, IRON_COLORS[3]!], [-0.19, 0.41, 0.18, IRON_COLORS[3]!],
  ] as const) {
    const [px, pz] = frame(u * scale, v * scale)
    pushTintedRock(positions, colors, {
      x: px, z: pz, scale: size * scale, yaw: yaw + rng() * TAU, variant: Math.floor(rng() * 0x7fffffff),
    }, tone, snow, 'ore')
  }
}

/** 雪只改变铁矿石顶色，湿泥不积雪。 */
export function pushDeposit(positions: number[], colors: number[], deposit: DepositPlacement, snow = 0): void {
  if (deposit.kind === 'clay') pushClay(positions, colors, deposit)
  else pushIronVein(positions, colors, deposit, snow)
}

export function collectDepositColors(deposits: readonly DepositPlacement[], snow: number): number[] {
  const positions: number[] = []
  const colors: number[] = []
  for (const deposit of deposits) pushDeposit(positions, colors, deposit, snow)
  return colors
}

export function pushDepositShadow(positions: number[], deposit: DepositPlacement, y: number): void {
  const { x, z, scale } = deposit
  if (deposit.kind === 'clay') {
    const [cx, cz] = localFrame(x, z, deposit.yaw)(-0.3 * scale, 0)
    pushShadowDisc(positions, cx, cz, y, scale * 0.97, 12)
  } else {
    pushShadowDisc(positions, x, z, y, scale * 0.78, 12)
    pushShadowDisc(positions, x, z, y, scale * 0.6, 12)
  }
}
