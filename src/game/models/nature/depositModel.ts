/**
 * 新土地矿点：黏土是低矮的暖色土丘，铁矿石是灰 / 铜金属块配少量黑石。
 * 与普通石头用同一套假光照和软阴影，但颜色分得开。
 */
import { Color } from 'three/webgpu'
import type { DepositPlacement } from '@src/game/core/hex/deposits'
import { mulberry32 } from '@src/game/core/random'
import { makeShading } from '@src/game/models/kit/light'
import { pushShadowDisc } from '@src/game/models/kit/shadow'
import { TAU, type Vec3 } from '@src/game/models/kit/geometry'
import { ROCK_SHADOW_OPACITY, pushTintedRock } from '@src/game/models/nature/rockModel'

export const DEPOSIT_SHADOW_COLOR = '#5b4a3d'
export const DEPOSIT_SHADOW_OPACITY = ROCK_SHADOW_OPACITY

/** 黏土的四档土色：矿点的土丘与建筑里的土垃 / 泥板都从这里取 */
export const CLAY_COLORS: readonly Color[] = ['#b9784f', '#c98b5e', '#d49a69', '#dfad7f'].map(
  (hex) => new Color(hex),
)
const COPPER_METAL_COLORS: readonly Color[] = ['#9f5635', '#b6673f', '#c57a4d', '#8f4c2f'].map(
  (hex) => new Color(hex),
)
const GRAY_METAL_COLORS: readonly Color[] = ['#6b7480', '#7a8490', '#89939f'].map(
  (hex) => new Color(hex),
)
const BLACK_STONE_COLORS: readonly Color[] = ['#30353b', '#3d434b'].map(
  (hex) => new Color(hex),
)
const CLAY_TOP = new Color('#e8bd8d')
const CLAY_GROUND = new Color('#b9835d')
/** 湿泥的深色：矿点内圈与采土场的湿泥地都用它 */
export const CLAY_WET = new Color('#936345')
const CLAY_CRACK = new Color('#70503b')
/** 铁矿石色档：灰金属与铜金属交错，采土场的矿石垛也用它当 tone */
export const IRON_COLORS: readonly Color[] = [
  GRAY_METAL_COLORS[0]!,
  COPPER_METAL_COLORS[0]!,
  GRAY_METAL_COLORS[1]!,
  COPPER_METAL_COLORS[1]!,
]
/** 铲面 / 手里的土坷垃：土丘体色与湿泥深色一对，跟矿点同源 */
export const CLAY_LUMP_COLORS: readonly [Color, Color] = [CLAY_COLORS[0]!, CLAY_WET]
const IRON_TOP = new Color('#e0a374')
const { tri } = makeShading(0.78, 0.32)
const BASE_Y = 0.024

/** 黏土：一圈低矮土丘，顶部略亮；一格里放两三个小丘 */
function pushClayMound(
  positions: number[],
  colors: number[],
  x: number,
  z: number,
  radius: number,
  height: number,
  color: Color,
  seed: number,
): void {
  const rng = mulberry32(seed)
  const segments = 7
  const rotation = rng() * TAU
  const base: Vec3[] = []
  const shoulder: Vec3[] = []
  for (let index = 0; index < segments; index++) {
    const angle = rotation + (index / segments) * TAU
    const wobble = 0.82 + rng() * 0.28
    base.push([x + Math.cos(angle) * radius * wobble, BASE_Y, z + Math.sin(angle) * radius * wobble])
    shoulder.push([
      x + Math.cos(angle) * radius * 0.55 * wobble,
      BASE_Y + height * (0.72 + rng() * 0.16),
      z + Math.sin(angle) * radius * 0.55 * wobble,
    ])
  }
  const top: Vec3 = [x, BASE_Y + height, z]
  const topColor = color.clone().lerp(CLAY_TOP, 0.34)

  for (let index = 0; index < segments; index++) {
    const next = (index + 1) % segments
    const outward: Vec3 = [
      Math.cos(rotation + ((index + 0.5) / segments) * TAU),
      0,
      Math.sin(rotation + ((index + 0.5) / segments) * TAU),
    ]
    tri(positions, colors, base[index]!, base[next]!, shoulder[next]!, color, 0.92, outward)
    tri(positions, colors, base[index]!, shoulder[next]!, shoulder[index]!, color, 1, outward)
    tri(positions, colors, shoulder[index]!, shoulder[next]!, top, topColor, 1, [0, 1, 0])
  }
}

/** 一格矿点的本体几何：坐标已是世界坐标 */
/**
 * 一格矿点的本体几何：坐标已是世界坐标。
 * `snow` 是雪盖强度（0~1），只盖铁矿的矿石顶 —— 黏土是湿泥，不积雪。
 */
export function pushDeposit(
  positions: number[],
  colors: number[],
  deposit: DepositPlacement,
  snow = 0,
): void {
  const rng = mulberry32(deposit.variant)
  if (deposit.kind === 'clay') {
    const color = CLAY_COLORS[Math.floor(rng() * CLAY_COLORS.length)]!
    // 一块低平的湿泥底色，让一格黏土在草地上先读成“滩”，再叠土丘
    const patchRadius = deposit.scale * (1.5 + rng() * 0.16)
    const segments = 10
    for (let index = 0; index < segments; index++) {
      const a0 = (index / segments) * TAU
      const a1 = ((index + 1) / segments) * TAU
      tri(
        positions,
        colors,
        [deposit.x, BASE_Y - 0.004, deposit.z],
        [deposit.x + Math.cos(a1) * patchRadius, BASE_Y - 0.004, deposit.z + Math.sin(a1) * patchRadius],
        [deposit.x + Math.cos(a0) * patchRadius, BASE_Y - 0.004, deposit.z + Math.sin(a0) * patchRadius],
        CLAY_GROUND,
        0.92,
        [0, 1, 0],
        true,
      )
    }
    // 内圈湿泥：让滩面有深浅，不是一块纯色圆盘
    for (let index = 0; index < segments; index++) {
      const a0 = (index / segments) * TAU
      const a1 = ((index + 1) / segments) * TAU
      const inner = patchRadius * (0.66 + rng() * 0.05)
      tri(
        positions,
        colors,
        [deposit.x, BASE_Y - 0.002, deposit.z],
        [deposit.x + Math.cos(a1) * inner, BASE_Y - 0.002, deposit.z + Math.sin(a1) * inner],
        [deposit.x + Math.cos(a0) * inner, BASE_Y - 0.002, deposit.z + Math.sin(a0) * inner],
        CLAY_WET,
        0.95,
        [0, 1, 0],
        true,
      )
    }
    // 几道短裂纹：从滩面往外岔开，近看有干裂的阅读感
    for (let index = 0; index < 4; index++) {
      const angle = rng() * TAU
      const start = patchRadius * (0.15 + rng() * 0.2)
      const end = patchRadius * (0.55 + rng() * 0.3)
      const width = 0.012 + rng() * 0.012
      const nx = Math.cos(angle + Math.PI / 2) * width
      const nz = Math.sin(angle + Math.PI / 2) * width
      const sx = deposit.x + Math.cos(angle) * start
      const sz = deposit.z + Math.sin(angle) * start
      const ex = deposit.x + Math.cos(angle) * end
      const ez = deposit.z + Math.sin(angle) * end
      tri(
        positions,
        colors,
        [sx + nx, BASE_Y - 0.001, sz + nz],
        [ex + nx, BASE_Y - 0.001, ez + nz],
        [ex - nx, BASE_Y - 0.001, ez - nz],
        CLAY_CRACK,
        1,
        [0, 1, 0],
        true,
      )
      tri(
        positions,
        colors,
        [sx + nx, BASE_Y - 0.001, sz + nz],
        [ex - nx, BASE_Y - 0.001, ez - nz],
        [sx - nx, BASE_Y - 0.001, sz - nz],
        CLAY_CRACK,
        1,
        [0, 1, 0],
        true,
      )
    }
    const count = 3 + Math.floor(rng() * 3)
    for (let index = 0; index < count; index++) {
      const angle = rng() * TAU
      const distance = deposit.scale * (index === 0 ? 0 : 0.28 + rng() * 0.3)
      pushClayMound(
        positions,
        colors,
        deposit.x + Math.cos(angle) * distance,
        deposit.z + Math.sin(angle) * distance,
        deposit.scale * (index === 0 ? 0.72 : 0.28 + rng() * 0.24),
        deposit.scale * (0.28 + rng() * 0.18),
        color,
        deposit.variant ^ Math.imul(index + 1, 0x9e3779b9),
      )
    }
    // 滩边几颗小泥粒，别让圆盘边缘太干净
    for (let index = 0; index < 3; index++) {
      const angle = rng() * TAU
      const distance = patchRadius * (0.88 + rng() * 0.12)
      pushTintedRock(
        positions,
        colors,
        {
          x: deposit.x + Math.cos(angle) * distance,
          z: deposit.z + Math.sin(angle) * distance,
          scale: deposit.scale * (0.06 + rng() * 0.05),
          yaw: rng() * TAU,
          variant: Math.floor(rng() * 0x7fffffff),
        },
        CLAY_CRACK,
        0,
        0,
      )
    }
    return
  }

  // 一格里：2 块黑石、2~4 块灰金属、2~4 块铜金属，金属是主体，尺寸只差一档
  const unit = deposit.scale
  const pieces: {
    readonly angle: number
    readonly distance: number
    readonly scale: number
    readonly color: Color
    readonly metal: boolean
  }[] = []

  for (let index = 0; index < 2; index++) {
    pieces.push({
      angle: deposit.yaw + 0.8 + index * 2.8 + rng() * 0.4,
      distance: unit * (0.38 + rng() * 0.12),
      scale: unit * (0.23 + rng() * 0.04),
      color: BLACK_STONE_COLORS[index % BLACK_STONE_COLORS.length]!,
      metal: false,
    })
  }
  const grayCount = 2 + Math.floor(rng() * 3)
  for (let index = 0; index < grayCount; index++) {
    pieces.push({
      angle: deposit.yaw + 0.2 + (index / grayCount) * TAU + rng() * 0.3,
      distance: unit * (0.34 + rng() * 0.14),
      scale: unit * (0.30 + rng() * 0.05),
      color: GRAY_METAL_COLORS[index % GRAY_METAL_COLORS.length]!,
      metal: true,
    })
  }
  const copperCount = 2 + Math.floor(rng() * 3)
  for (let index = 0; index < copperCount; index++) {
    pieces.push({
      angle: deposit.yaw + 1.4 + (index / copperCount) * TAU + rng() * 0.3,
      distance: unit * (0.34 + rng() * 0.14),
      scale: unit * (0.31 + rng() * 0.05),
      color: COPPER_METAL_COLORS[index % COPPER_METAL_COLORS.length]!,
      metal: true,
    })
  }

  for (const piece of pieces) {
    pushTintedRock(
      positions,
      colors,
      {
        x: deposit.x + Math.cos(piece.angle) * piece.distance,
        z: deposit.z + Math.sin(piece.angle) * piece.distance,
        scale: piece.scale,
        yaw: piece.angle + rng() * 0.6,
        variant: Math.floor(rng() * 0x7fffffff),
      },
      piece.metal ? piece.color.clone().lerp(IRON_TOP, 0.18) : piece.color,
      snow,
      0,
    )
  }

}

/**
 * 一格矿点的顶点色：换季重算用（与 `collectRockColors` 同一用法），位置照旧写进临时数组丢掉。
 */
export function collectDepositColors(deposits: readonly DepositPlacement[], snow: number): number[] {
  const positions: number[] = []
  const colors: number[] = []
  for (const deposit of deposits) pushDeposit(positions, colors, deposit, snow)
  return colors
}

/** 矿点脚下的一层软阴影，与石头同一套 */
export function pushDepositShadow(
  positions: number[],
  deposit: DepositPlacement,
  y: number,
): void {
  for (const factor of [0.42, 0.28]) {
    pushShadowDisc(positions, deposit.x, deposit.z, y, deposit.scale * factor)
  }
}
