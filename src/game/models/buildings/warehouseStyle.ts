import { Color } from 'three/webgpu'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { WOOD_FENCE, type FenceShape } from '@src/game/models/kit/fence'
import { localFrame } from '@src/game/models/kit/geometry'
import { canvasRollSpot, type TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'

export const WAREHOUSE_TENT = tentFabricOf({
  canvas: new Color('#fff5d8'), canvasShade: new Color('#ffac4e'), canvasDeep: new Color('#df6538'),
  trim: new Color('#ffd25b'), band: new Color('#198b93'), rope: PALETTE.rope,
  accent: [new Color('#ff9941'), new Color('#ffc451')],
})
export const TENT = {
  x: -0.226, z: -0.158, radius: 0.385, height: 0.924, sides: 12, poles: 6,
  yaw: -0.83, windowAngle: 5 * Math.PI / 6,
} satisfies TentShape
export const ROLL_ANGLE = 0.89
export const ROLL_SPOT = canvasRollSpot(TENT, ROLL_ANGLE)
export const SCAFFOLD = { x: 0.267, z: -0.227 }
export const FENCE_TONE = { ...WOOD_FENCE, girth: 1.45, cap: PALETTE.endGrain }
export const FENCE = {
  radius: 0.8, height: 0.18,
  sections: [{ from: 151, to: 227, posts: 4 }, { from: 241, to: 308, posts: 4 }],
} satisfies FenceShape

export interface CrateSpot {
  readonly x: number
  readonly z: number
  readonly size: number
  readonly yaw: number
  readonly y: number
}
export const CRATE = { base: BASE_Y + 0.003, heightRatio: 0.82, strapOffset: 0.34, lidRise: 0.0045 } as const
export function crateTop(spot: CrateSpot): number {
  return CRATE.base + spot.y + spot.size * CRATE.heightRatio
}

export const PALLET = { x: 0.571, z: 0.066, width: 0.496, depth: 0.28, yaw: -0.91, height: 0.052 }
const onPallet = localFrame(PALLET.x, PALLET.z, PALLET.yaw)
const baseCrate = (offset: number): CrateSpot => {
  const [x, z] = onPallet(offset, 0)
  return { x, z, size: 0.218, yaw: PALLET.yaw, y: PALLET.height }
}
const left = baseCrate(-0.117)
export const CRATES = [
  left, baseCrate(0.117),
  { x: PALLET.x, z: PALLET.z, size: 0.202, yaw: PALLET.yaw + 0.22, y: crateTop(left) - CRATE.base + CRATE.lidRise },
] as const

export const BARRELS = [
  { x: -0.568, z: 0.245, radius: 0.119, height: 0.286 },
  { x: -0.355, z: 0.394, radius: 0.109, height: 0.232 },
  { x: 0.568, z: -0.331, radius: 0.097, height: 0.226, lying: true },
] as const
export const SACKS = [
  { x: -0.166, z: 0.545, radius: 0.116, height: 0.265, tie: WAREHOUSE_TENT.band },
  { x: -0.366, z: 0.611, radius: 0.086, height: 0.188, tie: PALETTE.flag },
  { x: 0.006, z: 0.704, radius: 0.092, height: 0.202, tie: PALETTE.flag },
] as const

export const HOIST = { x: 0.389, z: -0.532, height: 0.915 }
export const LOAD = { x: 0.387, z: -0.183, size: 0.187, yaw: -0.52, y: 0.58 }
export const PULLEY_Y = 1.033
export const KNOT_Y = crateTop(LOAD) + 0.102
export const TREES: readonly TreeItem[] = [
  { x: -0.679, z: -0.069, scale: 0.494, yaw: 0.7, tone: 0, variant: 1,
    bendX: 0.02, bendZ: -0.015, swayPhase: 0.5, swayAmp: 0.04, swayRate: 2.3 },
  { x: 0.026, z: -0.647, scale: 0.428, yaw: 2.2, tone: 1, variant: 0,
    bendX: -0.018, bendZ: 0.012, swayPhase: 1.9, swayAmp: 0.035, swayRate: 2.6 },
  { x: -0.349, z: -0.595, scale: 0.339, yaw: 3.9, tone: 1, variant: 1,
    bendX: 0.03, bendZ: 0.02, swayPhase: 4.1, swayAmp: 0.05, swayRate: 2.2 },
]
