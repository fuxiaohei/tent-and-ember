import { Color } from 'three/webgpu'
import { BASE_Y } from '@src/game/models/kit/palette'
import { localFrame, TILE_STEP_X } from '@src/game/models/kit/geometry'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'
import { QUARRY_TENT, stoneStack } from './quarryStyle'

export const ANNEX_X = TILE_STEP_X
export const STONE_YARD_TENT = tentFabricOf({
  ...QUARRY_TENT, canvasShade: new Color('#61b6ed'), canvasDeep: new Color('#293d7e'), band: new Color('#3558a9'),
})
export const PIT = { x: ANNEX_X + 0.205, z: -0.033, radius: 0.387, yaw: -0.605 }
export const GANTRY = { half: 0.45, beam: 0.896, spread: 0.196 }
const [poleX, poleZ] = localFrame(PIT.x, PIT.z, PIT.yaw)(GANTRY.half, 0)
export const PENNANT = { x: poleX, z: poleZ, height: 1.293, length: 0.36, yaw: Math.PI - 0.12 }
export const LOAD = { ...PIT, w: 0.28, h: 0.169, d: 0.222, y: 0.36 }
export const CABLE = { top: BASE_Y + GANTRY.beam - 0.102, bottom: BASE_Y + LOAD.y + LOAD.h + 0.106 }
export const RAMP = {
  x: PIT.x + Math.cos(0.251) * 0.07, z: PIT.z + Math.sin(0.251) * 0.07,
  yaw: 0.251, length: 0.54, width: 0.148, low: -0.001, high: 0.078,
}
export const STACK = { x: ANNEX_X - 0.404, z: -0.334, yaw: -0.595 }
export const BLOCKS = stoneStack(STACK)
export const SPLIT = { x: ANNEX_X - 0.474, z: 0.306, yaw: -0.38, w: 0.376, h: 0.206, d: 0.243, y: 0 }
export const YARD_GROUND = [
  { ...PIT, radius: 0.477 }, { ...SPLIT, radius: 0.262 }, { ...STACK, radius: 0.276 },
  { x: ANNEX_X - 0.737, z: -0.106, radius: 0.109 }, { x: ANNEX_X - 0.59, z: -0.142, radius: 0.083 },
]
export const DEBRIS = ([
  [-0.65, 0.213, 0.057], [-0.555, 0.124, 0.04], [-0.4, 0.479, 0.045], [-0.309, 0.416, 0.03],
  [-0.216, 0.434, 0.06], [-0.169, 0.486, 0.038], [-0.14, 0.577, 0.036], [0.26, 0.54, 0.05],
  [0.516, 0.431, 0.051], [0.615, 0.35, 0.042], [0.112, -0.486, 0.066], [0.056, -0.546, 0.04],
] as const).map(([x, z, radius]) => [ANNEX_X + x, z, radius] as const)
export const PIT_TREES: readonly TreeItem[] = [
  { x: ANNEX_X + 0.67, z: 0.189, scale: 0.51, yaw: 1.3, tone: 1, variant: 0,
    bendX: 0.018, bendZ: -0.012, swayPhase: 2.1, swayAmp: 0.038, swayRate: 2.4 },
  { x: ANNEX_X + 0.238, z: -0.661, scale: 0.467, yaw: 3.2, tone: 0, variant: 1,
    bendX: -0.022, bendZ: 0.018, swayPhase: 4.6, swayAmp: 0.05, swayRate: 2.7 },
]
