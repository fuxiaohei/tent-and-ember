/** 卷心菜田：外叶摊成莲座，内叶向上卷成一颗浅色菜心。 */
import { clamp01 } from '@src/game/core/math'
import type { CropStage } from '@src/game/core/hex/specimens'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { cap, oval, pushBeam, pushPebble, wrap } from '@src/game/models/kit/primitives'
import { TAU, polarPoint, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide, tri } from '@src/game/models/kit/light'
import type { BuildingParts } from '@src/game/models/types'
import { BED_TOP, SEED_Y, buildField } from '@src/game/models/fields/bed'
import { pushLeaf, pushSprout } from '@src/game/models/fields/leaf'
import { CABBAGES, CABBAGE, type CabbageSpot } from '@src/game/models/fields/cabbageStyle'

/** 菜心外面三片包叶沿球面旋上来，边缘逐渐收拢。 */
function pushHead(positions: number[], colors: number[], { x, z, seed }: CabbageSpot): void {
  const scale = 0.95 + (seed * 7 % 5) * 0.023
  const r = CABBAGE.headWidth * scale
  const h = CABBAGE.head * scale
  const y = SEED_Y + 0.03
  const base = oval(y + h * 0.23, r * 0.63, r * 0.63, z, x)
  const belly = oval(y + h * 0.54, r * 0.81, r * 0.81, z, x)
  const crown = oval(y + h * 0.89, r * 0.59, r * 0.59, z, x)
  cap(positions, colors, base, [x, y, z], C.cabbageLeaf, [0, -1, 0])
  wrap(positions, colors, base, belly, CABBAGE.wrap)
  wrap(positions, colors, belly, crown, C.cabbageHead)
  cap(positions, colors, crown, [x, y + h, z], CABBAGE.heart)
  for (let i = 0; i < 3; i++) {
    const yaw = seed * 2.4 + i * TAU / 3
    const point = (angle: number, radius: number, t: number) => polarPoint(x, z, r * radius, yaw + angle, y + t * h)
    const root = point(-0.24, 0.65, 0.07)
    const hint: Vec3 = [Math.cos(yaw), 0.65, Math.sin(yaw)]
    const leaf = i === 0 ? CABBAGE.leaf : CABBAGE.wrap
    const waist = (k: number) => point(k * 0.58, 1.09 - 0.021 * k * k + k * 0.027, 0.48)
    const edge = (k: number) => point(0.18 + k * 0.56, 0.85 + k * k * 0.043, 0.85 - k * k * 0.042 + k * 0.04)
    const rim = (k: number) => point(0.52 + k * 0.51, 0.31 + k * k * 0.135, 1.02 - k * k * 0.065 + k * 0.046)
    for (let j = -2; j < 2; j++) {
      tri(positions, colors, root, waist(j), waist(j + 1), CABBAGE.shade, 1, hint)
      quadSide(positions, colors, waist(j), waist(j + 1), edge(j + 1), edge(j), leaf, 1, hint)
      quadSide(positions, colors, edge(j), edge(j + 1), rim(j + 1), rim(j), C.cabbageHead, 1.04, hint)
    }
  }
}

function pushPlant(positions: number[], colors: number[], spot: CabbageSpot, stage: CropStage): void {
  if (stage === 'sown') return pushSprout(positions, colors, spot, CABBAGE.sown, 'broad')
  const { x, z, seed } = spot
  if (stage === 'harvested') {
    pushBeam(positions, colors, [x, BED_TOP, z], [x, SEED_Y + 0.05, z], 0.045, C.cabbageLeaf, 7, C.canvas)
    for (let i = 0; i < 1 + seed % 3; i++) {
      pushLeaf(positions, colors, x, SEED_Y + 0.015, z, seed + i * 2.4, 0.134, 0.095, -0.007,
        i === 0 ? C.cabbageLeaf : CABBAGE.leaf)
    }
    return
  }
  const ripe = stage === 'ripe'
  for (let i = 0; i < 6; i++) {
    const angle = seed * 1.7 + i * TAU / 6
    const tilt = i % 2 ? 0.124 : 0.065
    pushLeaf(positions, colors, x, SEED_Y + 0.014, z, angle, ripe ? 0.206 : 0.166,
      ripe ? 0.186 : 0.145, tilt, i % 2 ? CABBAGE.leaf : CABBAGE.shade)
  }
  if (ripe) return pushHead(positions, colors, spot)
  pushPebble(positions, colors, x, z, 0.05, 0.085, C.cabbageLeaf, SEED_Y)
  for (let i = 0; i < 3; i++) {
    pushLeaf(positions, colors, x, SEED_Y + 0.037, z, seed + i * TAU / 3, 0.076, 0.105, 0.13, CABBAGE.wrap)
  }
}

export function buildCabbageFieldGeometry(stage: CropStage): BuildingParts {
  const shadow = stage === 'ripe' ? 0.2 : stage === 'growing' ? 0.17 : 0.12
  return buildField(`cabbage-field-${stage}`, CABBAGES, 0.125, shadow,
    (y) => clamp01((y - BED_TOP) / 0.2) * 0.4,
    (positions, colors) => {
      for (const spot of CABBAGES) pushPlant(positions, colors, spot, stage)
    })
}
