/** 莓果田：七丛阔叶，白花谢后在原处挂上红莓。 */
import { clamp01 } from '@src/game/core/math'
import type { CropStage } from '@src/game/core/hex/specimens'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { cap, oval, pushBeam, pushPebble, wrap } from '@src/game/models/kit/primitives'
import { TAU, polarPoint, type Vec3 } from '@src/game/models/kit/geometry'
import { tri } from '@src/game/models/kit/light'
import type { BuildingParts } from '@src/game/models/types'
import { BED_TOP, SEED_Y, buildField } from '@src/game/models/fields/bed'
import { pushLeaf, pushSprout } from '@src/game/models/fields/leaf'
import { BUSHES, BUSH, type BushSpot } from '@src/game/models/fields/berryStyle'

/** 上宽下收的圆莓，果肩带高光，顶上压一枚星形绿萼。 */
function pushBerry(positions: number[], colors: number[], [x, y, z]: Vec3, r: number, yaw: number): void {
  const base = oval(y - r * 0.62, r * 0.59, r * 0.59, z, x)
  const belly = oval(y + r * 0.18, r, r, z, x)
  const crown = oval(y + r * 0.71, r * 0.74, r * 0.74, z, x)
  cap(positions, colors, base, [x, y - r * 1.15, z], BUSH.shadow, [0, -1, 0])
  wrap(positions, colors, base, belly, BUSH.red)
  wrap(positions, colors, belly, crown, BUSH.red)
  // 籽落在每块果面中线，沿斜面向下收。偶数面高一档。
  for (let i = 0; i < belly.length; i++) {
    const a = belly[i]!
    const b = belly[(i + 1) % belly.length]!
    const pip = (side: number, drop: number): Vec3 => {
      const k = 1.035 - drop * 0.41
      return [
        x + ((a[0] + b[0]) / 2 - x) * k + (a[0] - b[0]) * side,
        a[1] - r * 0.8 * drop,
        z + ((a[2] + b[2]) / 2 - z) * k + (a[2] - b[2]) * side,
      ]
    }
    const t = i % 2 === 0 ? 0.02 : 0.34
    tri(positions, colors, pip(-0.105, t), pip(0.105, t), pip(0, t + 0.34), C.canvas, 1, [0, 1, 0])
  }
  const top: Vec3 = [x, y + r * 0.88, z]
  cap(positions, colors, crown, top, BUSH.blush)
  for (let i = 0; i < 5; i++) {
    const angle = yaw + i * TAU / 5
    const tip = polarPoint(x, z, r * 0.74, angle, y + r * 0.79)
    const left = polarPoint(x, z, r * 0.29, angle - TAU / 10, y + r * 0.86)
    const right = polarPoint(x, z, r * 0.29, angle + TAU / 10, y + r * 0.86)
    tri(positions, colors, left, tip, right, C.sprout, 1, [0, 1, 0])
    tri(positions, colors, left, [x, y + r, z], right, C.crop, 1, [0, 1, 0])
  }
  tri(positions, colors, [x - r * 0.3, y + r * 0.68, z + r * 0.79],
    [x + r * 0.19, y + r * 0.68, z + r * 0.79], [x - r * 0.14, y + r * 0.31, z + r * 0.98],
    C.trim, 1, [0, 1, 1])
}

function pushBloom(positions: number[], colors: number[], [x, y, z]: Vec3, yaw: number): void {
  for (let i = 0; i < 5; i++) {
    pushLeaf(positions, colors, x, y, z, yaw + i * TAU / 5, 0.05, 0.037, 0.01, C.trim)
  }
  pushPebble(positions, colors, x, z, 0.018, 0.019, C.cornCob, y)
}

function pushBush(positions: number[], colors: number[], spot: BushSpot, stage: CropStage): void {
  if (stage === 'sown') return pushSprout(positions, colors, spot, BUSH.sown, 'broad')
  const { x, z, seed } = spot
  const ripe = stage === 'ripe'
  const dry = stage === 'harvested'
  const scale = dry ? 0.69 : ripe ? 1 : 0.85
  pushPebble(positions, colors, x, z, 0.115 * scale, 0.245 * scale, dry ? C.witherDark : BUSH.shade, SEED_Y)
  for (let i = 0; i < 12; i++) {
    const tier = i % 3
    const yaw = seed * 2.1 + (Math.floor(i / 3) + 0.5) * TAU / 4 + (tier - 2) * 0.32
    const level = (0.055 + 0.078 * tier) * scale
    const leaf = dry ? (i % 4 === 0 ? C.crop : C.wither) : [BUSH.shade, BUSH.leaf, C.sprout][tier]!
    pushLeaf(positions, colors, x, SEED_Y + level, z, yaw,
      [0.236, 0.202, 0.122][tier]! * scale, [0.18, 0.165, 0.093][tier]! * scale,
      dry ? -level * 0.8 : (tier * 0.055 - 0.022) * scale, leaf)
  }
  if (dry) {
    for (const angle of [seed, seed + 2.4]) {
      const [bx, by, bz] = polarPoint(x, z, 0.13, angle, SEED_Y + 0.003)
      pushLeaf(positions, colors, bx, by, bz, angle + 1.1, 0.11, 0.08, 0, C.witherDark)
    }
    return
  }
  for (let i = 0; i < BUSH.berries; i++) {
    const yaw = seed * 2.1 + i * TAU / BUSH.berries
    const high = (seed + i) % 2 === 0
    const at = polarPoint(x, z, (high ? 0.112 : 0.153) * scale, yaw, SEED_Y + (high ? 0.244 : 0.167) * scale)
    pushBeam(positions, colors, [x, SEED_Y + 0.19 * scale, z], at, 0.009, C.cropDark, 4)
    if (ripe) pushBerry(positions, colors, at, BUSH.radius * (high ? 1 : 0.85), yaw)
    else pushBloom(positions, colors, at, yaw)
  }
}

export function buildBerryFieldGeometry(stage: CropStage): BuildingParts {
  return buildField(`berry-field-${stage}`, BUSHES, 0.164, stage === 'sown' ? 0.16 : 0.3,
    (y) => clamp01((y - BED_TOP) / BUSH.height),
    (positions, colors) => {
      for (const spot of BUSHES) pushBush(positions, colors, spot, stage)
    })
}
