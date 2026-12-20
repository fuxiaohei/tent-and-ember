import { Color } from 'three/webgpu'
import type { FenceShape } from '@src/game/models/kit/fence'
import type { TreeItem } from '@src/game/models/types'
import { canvasRollSpot, type TentShape } from '@src/game/models/parts/tentModel'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'
import { LUMBER_TENT } from './lumberCampStyle'

export const TENT = {
  x: -0.094, z: -0.313, radius: 0.36, height: 0.865,
  sides: 12, poles: 6, yaw: -0.61, windowAngle: 5 * Math.PI / 6,
} satisfies TentShape
export const SAWMILL_TENT = tentFabricOf({
  ...LUMBER_TENT, canvasShade: new Color('#99d4ac'),
  canvasDeep: new Color('#285856'), band: new Color('#20736a'),
})
export const ROLL_ANGLE = 1.18
export const ROLL_SPOT = canvasRollSpot(TENT, ROLL_ANGLE)
export const SCAFFOLD = { x: 0.364, z: -0.416 }

// 首视角从左到右：原木入场、开料、成板打捆。台面长边沿局部 x，锯轴沿局部 z。
export const LOG_STACK = {
  x: -0.419, z: 0.309, yaw: -0.84, rows: [3, 2, 1], length: 0.304, radius: 0.06, core: true,
} as const
export const SAW_TABLE = { x: 0.086, z: 0.493, yaw: -0.38 }
export const PLANK_STACK = { x: 0.529, z: -0.107, yaw: -0.35, layers: 9, length: 0.417, width: 0.218 }
export const LOG_SIGN = { x: -0.619, z: 0.007, yaw: -0.425, height: 0.553 }
export const LOOSE_LOG = { x: 0.528, z: 0.428, yaw: -1.19, length: 0.27, radius: 0.059 }
export const STUMPS = [
  { x: -0.293, z: 0.647, radius: 0.074, height: 0.106 },
  { x: 0.633, z: 0.142, radius: 0.07, height: 0.085 },
] as const
export const FENCE = {
  radius: 0.8, height: 0.18,
  sections: [{ from: 136, to: 233, posts: 5 }, { from: 247, to: 325, posts: 4 }],
} satisfies FenceShape
export const TREES: readonly TreeItem[] = [
  { x: -0.535, z: -0.33, scale: 0.55, yaw: 0.6, tone: 0, variant: 0,
    bendX: 0.02, bendZ: -0.015, swayPhase: 0.5, swayAmp: 0.04, swayRate: 2.3 },
  { x: 0.288, z: -0.57, scale: 0.51, yaw: 2.2, tone: 1, variant: 1,
    bendX: -0.018, bendZ: 0.012, swayPhase: 1.9, swayAmp: 0.035, swayRate: 2.6 },
  { x: 0.555, z: -0.388, scale: 0.345, yaw: 1.2, tone: 1, variant: 0,
    bendX: -0.02, bendZ: -0.01, swayPhase: 2.6, swayAmp: 0.045, swayRate: 2.4 },
]
