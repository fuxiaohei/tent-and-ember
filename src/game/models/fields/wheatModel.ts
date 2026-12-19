/** 小麦田：每穴两株，青麦抽叶，熟麦低头，收割后地上留两束麦秸。 */
import { clamp01 } from '@src/game/core/math'
import type { CropStage } from '@src/game/core/hex/specimens'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { cap, pushBeam } from '@src/game/models/kit/primitives'
import { polarPoint, type Vec3 } from '@src/game/models/kit/geometry'
import type { BuildingParts } from '@src/game/models/types'
import { BED_TOP, SEED_Y, buildField } from '@src/game/models/fields/bed'
import { pushLeaf, pushSprout } from '@src/game/models/fields/leaf'
import { WHEATS, WHEAT, type WheatSpot } from '@src/game/models/fields/wheatStyle'

/** 麦粒沿弯曲的穗轴两两抱合，顶部单独一粒。 */
function pushEar(positions: number[], colors: number[], at: Vec3, yaw: number): void {
  const dx = Math.cos(yaw)
  const dz = Math.sin(yaw)
  const point = (t: number, side: number, depth = 0): Vec3 => {
    const bend = WHEAT.ear * (t * 0.12 + t * t * 0.24) + depth
    return [at[0] + dx * bend - dz * side, at[1] + WHEAT.ear * t, at[2] + dz * bend + dx * side]
  }
  const grain = (t: number, side: number): void => {
    const mid = t + 0.21
    const x = side * 0.026
    const ring = [point(mid, x - 0.031), point(mid, x, 0.039), point(mid, x + 0.031), point(mid, x, -0.039)]
    cap(positions, colors, ring, point(t, 0), C.wheatEar, [0, -1, 0])
    cap(positions, colors, ring, point(t + 0.43, side * 0.056), WHEAT.grain)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) grain(i * 0.227, side)
    pushBeam(positions, colors, point(0.68, side * 0.029), point(1.12, side * 0.064), 0.004, C.wheatEar, 3)
  }
  grain(0.63, 0)
}

function pushWheat(positions: number[], colors: number[], spot: WheatSpot, stage: CropStage): void {
  if (stage === 'sown') return pushSprout(positions, colors, spot, WHEAT.sown, 'blade')
  const { x, z, seed } = spot
  const ripe = stage === 'ripe'
  for (const side of [-1, 1]) {
    const yaw = seed * 2.399 + side * Math.PI / 2
    const variation = 0.9 + (seed * 7 % 5) * 0.037 + side * 0.07
    const height = WHEAT.height * variation * (ripe ? 1 : 0.56)
    const root = polarPoint(x, z, 0.034, yaw, BED_TOP)
    if (stage === 'harvested') {
      const cut = polarPoint(x, z, 0.05, yaw, BED_TOP + 0.094 * variation)
      pushBeam(positions, colors, root, cut, 0.016, C.wheatStalk, 5, C.canvas)
      continue
    }
    const stalk = (t: number) => polarPoint(x, z, 0.034 + t * 0.038, yaw, BED_TOP + height * t)
    pushBeam(positions, colors, root, stalk(1), WHEAT.stem, ripe ? C.wheatStalk : WHEAT.shade, 4)
    for (let i = 0; i < 3; i++) {
      const leaf = ripe ? [C.wheatLeafDark, C.wheatLeaf, C.wheatStalk][i]! : i === 0 ? WHEAT.shade : WHEAT.spring
      pushLeaf(positions, colors, ...stalk(0.23 + i * 0.28), yaw + (i - 1) * 1.75,
        0.155 - i * 0.008, 0.073, (i - 0.55) * (ripe ? 0.07 : 0.09), leaf, 'blade')
    }
    if (ripe) pushEar(positions, colors, stalk(1), yaw + side * 1.37)
  }
}

/** 麦秸沿行间铺开，束腰处收紧。 */
function pushStraw(positions: number[], colors: number[], side: number): void {
  const x = side * 0.165
  const y = SEED_Y + 0.038
  const z = side * 0.29
  for (let i = -2; i <= 2; i++) {
    const reach = 0.3 - Math.abs(i) * 0.02
    const mid: Vec3 = [x, y + (i % 2) * 0.009, z + i * 0.012]
    for (const end of [-1, 1]) {
      const tip: Vec3 = [x + reach * end, SEED_Y + 0.016, z + i * 0.035 + end * 0.027]
      pushBeam(positions, colors, mid, tip, 0.015, i % 2 ? C.wheatStalk : C.canvasDeep, 4, C.canvas)
    }
  }
  pushBeam(positions, colors, [x - 0.026, y, z], [x + 0.026, y, z], 0.043, C.rope, 8)
}

export function buildWheatFieldGeometry(stage: CropStage): BuildingParts {
  const shadow = stage === 'ripe' ? 0.17 : stage === 'growing' ? 0.15 : 0.11
  return buildField(`wheat-field-${stage}`, WHEATS, 0.115, shadow,
    (y) => clamp01((y - BED_TOP) / WHEAT.height),
    (positions, colors) => {
      for (const spot of WHEATS) pushWheat(positions, colors, spot, stage)
      if (stage === 'harvested') {
        pushStraw(positions, colors, -1)
        pushStraw(positions, colors, 1)
      }
    })
}
