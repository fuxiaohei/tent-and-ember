import { Color } from 'three/webgpu'
import { TILE_STEP_X } from '@src/game/models/kit/geometry'
import type { TreeItem } from '@src/game/models/types'
import type { TentShape } from '@src/game/models/parts/tentModel'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'
import { CHILD_FABRIC, RESIDENCE_TENT } from './residenceStyle'

export const ANNEX_X = TILE_STEP_X
export const STONE_RESIDENCE_TENT = tentFabricOf({
  ...CHILD_FABRIC, canvasShade: new Color('#bde6cb'), trim: RESIDENCE_TENT.trim,
  accent: [new Color('#8bdac2'), new Color('#ffcf80')],
})
export const MID_TENT = {
  x: ANNEX_X - 0.248, z: -0.327, radius: 0.302, height: 0.674, sides: 12, poles: 5,
  yaw: -0.21, windowAngle: 2.83,
} satisfies TentShape
export const SMALL_TENT = {
  x: ANNEX_X + 0.323, z: -0.251, radius: 0.204, height: 0.454, sides: 10, poles: 4, yaw: 0.38,
} satisfies TentShape
export const ROLL_ANGLE_MID = 2.38
export const ROLL_ANGLE_SMALL = 1.53
export const PLOT = { x: ANNEX_X + 0.045, z: 0.483, w: 0.471, d: 0.304, yaw: -0.2 } as const
export const ANNEX_RACK = { x: ANNEX_X - 0.483, z: 0.339, yaw: -0.853, width: 0.483 } as const
export const ANNEX_BENCH = { x: ANNEX_X + 0.498, z: 0.165, yaw: -1.3 } as const
export const ANNEX_JAR = { x: ANNEX_X + 0.634, z: -0.118, radius: 0.113, height: 0.217 } as const
export const STUMP = { x: ANNEX_X + 0.029, z: 0.103 } as const
export const YARD_GROUND = [
  { x: MID_TENT.x, z: MID_TENT.z, radius: 0.358 },
  { x: SMALL_TENT.x, z: SMALL_TENT.z, radius: 0.254 },
  { x: PLOT.x, z: PLOT.z, radius: 0.275 },
  { x: ANNEX_RACK.x, z: ANNEX_RACK.z, radius: 0.236 },
]
export const ANNEX_TREES: readonly TreeItem[] = [
  { x: ANNEX_X + 0.537, z: -0.491, scale: 0.48, yaw: 3.6, tone: 1, variant: 0, bendX: -0.02, bendZ: 0.012, swayPhase: 2.1, swayAmp: 0.04, swayRate: 2.4 },
  { x: ANNEX_X + 0.496, z: 0.493, scale: 0.4, yaw: 0.9, tone: 0, variant: 1, bendX: 0.024, bendZ: -0.018, swayPhase: 4.7, swayAmp: 0.048, swayRate: 2.8 },
]
