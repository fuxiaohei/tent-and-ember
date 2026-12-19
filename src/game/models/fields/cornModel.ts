/** 玉米田：九株高秆，成熟时上半段露出金黄的玉米棒与分叉雄穗。 */
import { clamp01 } from '@src/game/core/math'
import type { CropStage } from '@src/game/core/hex/specimens'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { cap, pushBeam } from '@src/game/models/kit/primitives'
import { TAU, cross, normalize, polarPoint, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import type { BuildingParts } from '@src/game/models/types'
import { BED_TOP, SEED_Y, buildField } from '@src/game/models/fields/bed'
import { pushLeaf, pushSprout } from '@src/game/models/fields/leaf'
import { CORNS, CORN, type CornSpot } from '@src/game/models/fields/cornStyle'

/** 每排籽粒从窄缝鼓起，亮面和阴面共用一圈棱。 */
function pushCob(positions: number[], colors: number[], at: Vec3, yaw: number): void {
  const axis = normalize([Math.cos(yaw) * 0.7, 1, Math.sin(yaw) * 0.7])
  const n1 = normalize(cross([0, 1, 0], axis))
  const n2 = cross(axis, n1)
  const sides = 8
  const center = (t: number): Vec3 => [
    at[0] + axis[0] * CORN.cobLength * t,
    at[1] + axis[1] * CORN.cobLength * t,
    at[2] + axis[2] * CORN.cobLength * t,
  ]
  const radial = (i: number): Vec3 => {
    const c = Math.cos(i * TAU / sides)
    const s = Math.sin(i * TAU / sides)
    return [n1[0] * c + n2[0] * s, n1[1] * c + n2[1] * s, n1[2] * c + n2[2] * s]
  }
  const ring = (t: number, radius: number): Vec3[] => {
    const [x, y, z] = center(t)
    return Array.from({ length: sides }, (_, i): Vec3 => {
      const [dx, dy, dz] = radial(i)
      return [x + dx * radius, y + dy * radius, z + dz * radius]
    })
  }
  let lower = ring(0, 0.022)
  const band = (upper: Vec3[], husk: boolean, bias: number): void => {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      const color = husk ? CORN.leaf : i % 2 ? CORN.kernel : C.cornCob
      quadSide(positions, colors, lower[i]!, lower[j]!, upper[j]!, upper[i]!, color, bias, radial(i + 0.5))
    }
    lower = upper
  }
  band(ring(0.23, 0.071), true, 1)
  for (let row = 0; row < 4; row++) {
    const r = [0.084, 0.085, 0.079, 0.067][row]!
    band(ring(0.3 + row * 0.17, r), false, 0.99)
    band(ring(0.4 + row * 0.17, r - 0.014), false, 1.1)
  }
  cap(positions, colors, lower, center(1), CORN.kernel, axis)
  for (const side of [-1, 1]) {
    pushLeaf(positions, colors, ...at, yaw + side * 0.78, 0.185, 0.108, 0.14, CORN.leaf)
  }
}

function pushPlant(positions: number[], colors: number[], spot: CornSpot, stage: CropStage): void {
  if (stage === 'sown') return pushSprout(positions, colors, spot, CORN.sown, 'blade')
  const { x, z, seed } = spot
  const yaw = seed * 2.399
  const root: Vec3 = [x, BED_TOP, z]
  if (stage === 'harvested') {
    const cut = polarPoint(x, z, 0.018, yaw, BED_TOP + CORN.stump * (0.6 + seed % 4 * 0.1))
    pushBeam(positions, colors, root, cut, CORN.stem, C.wither, 6, C.canvas)
    pushLeaf(positions, colors, x, SEED_Y + 0.044, z, yaw, 0.157, 0.074, -0.038, C.wither, 'blade')
    return
  }
  const ripe = stage === 'ripe'
  const height = CORN.height * (ripe ? 1 : CORN.growing.scale) * (0.94 + (seed * 7 % 5) * 0.02)
  const stalk = (t: number) => polarPoint(x, z, 0.034 * t, yaw, BED_TOP + height * t)
  const top = stalk(1)
  pushBeam(positions, colors, root, stalk(0.55), CORN.stem, C.cornStalk, 5)
  pushBeam(positions, colors, stalk(0.55), top, CORN.stem * 0.68, C.cornStalk, 5, C.cornStalk)
  const count = ripe ? CORN.leaves : CORN.growing.leaves
  const cobYaw = seed * 1.7 + 0.8
  for (let i = 0; i < count; i++) {
    const t = 0.15 + i / (count - 1) * 0.79
    const span = 1 - Math.abs(t - 0.45) * 0.45
    const angle = cobYaw + (i % 2 ? 1.4 : -1.4) + Math.sin(i * 2.4 + seed) * 0.54
    pushLeaf(positions, colors, ...stalk(t), angle, CORN.leafLength * span,
      CORN.leafWidth * span, (t - 0.57) * 0.23 * (ripe ? 1 : 0.55),
      i < 3 ? CORN.shade : i % 2 ? CORN.leaf : C.cornLeaf, 'blade')
  }
  if (!ripe) return
  pushCob(positions, colors, stalk(CORN.cobAt + (seed * 5 % 3) * 0.035), cobYaw)
  if (seed % 3 === 1) pushCob(positions, colors, stalk(CORN.cobAt - 0.12), cobYaw + Math.PI)
  for (let i = 0; i < 3; i++) {
    const tip = polarPoint(top[0], top[2], 0.05, yaw + i * TAU / 3, top[1] + CORN.tassel * (i === 0 ? 1 : 0.72))
    pushBeam(positions, colors, top, tip, 0.009, C.cornCobDark, 4, C.cornCob)
  }
}

function pushFallen(positions: number[], colors: number[]): void {
  const y = SEED_Y + 0.02
  for (const side of [-1, 1]) {
    const z = side * 0.2
    pushBeam(positions, colors, [-0.43, y, z + 0.04], [0.43, y, z - 0.04], 0.02, C.witherDark, 5, C.canvas)
    for (let i = -1; i <= 1; i++) {
      pushLeaf(positions, colors, i * 0.25, y, z - i * 0.023, side + i * 2.3, 0.18, 0.075, -0.012, C.wither)
    }
  }
}

export function buildCornFieldGeometry(stage: CropStage): BuildingParts {
  const shadow = stage === 'ripe' ? 0.24 : stage === 'growing' ? 0.2 : 0.14
  return buildField(`corn-field-${stage}`, CORNS, 0.14, shadow,
    (y) => clamp01((y - BED_TOP) / CORN.height),
    (positions, colors) => {
      for (const spot of CORNS) pushPlant(positions, colors, spot, stage)
      if (stage === 'harvested') pushFallen(positions, colors)
    })
}
