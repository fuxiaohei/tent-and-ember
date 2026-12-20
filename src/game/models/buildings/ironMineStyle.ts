import { BASE_Y, PALETTE as C } from '@src/game/models/kit/palette'
import type { TreeItem } from '@src/game/models/types'
import { IRON_TENT } from './ironYard'

export const VEIN = { x: -0.306, z: 0.39, yaw: -0.72, scale: 0.433, variant: 31 }
export const SHAFT = { x: 0.44, z: -0.138, yaw: -0.914, half: 0.194, height: 0.849 }
export const BASKET = { x: 0.14, z: 0.574, yaw: -0.596 }
export const BUCKET_Y = 0.342
export const CABLE = { top: BASE_Y + SHAFT.height - 0.091, bottom: BASE_Y + BUCKET_Y + 0.284 }
export const CHIPS = [
  [-0.549, 0.343, 0.042], [-0.487, 0.514, 0.057], [-0.402, 0.581, 0.036], [-0.294, 0.621, 0.049],
  [-0.176, 0.649, 0.031], [-0.077, 0.521, 0.036], [-0.045, 0.636, 0.053], [0.327, 0.478, 0.063],
  [0.377, 0.396, 0.043], [0.436, 0.358, 0.027], [0.583, 0.156, 0.039], [0.537, 0.208, 0.032],
] as const

const trees: readonly TreeItem[] = [
  { x: -0.531, z: -0.426, scale: 0.485, yaw: 1.9, tone: 0, variant: 1,
    bendX: 0.018, bendZ: -0.012, swayPhase: 1.2, swayAmp: 0.042, swayRate: 2.2 },
  { x: 0.219, z: -0.608, scale: 0.46, yaw: 0.4, tone: 1, variant: 0,
    bendX: -0.02, bendZ: 0.014, swayPhase: 3.8, swayAmp: 0.032, swayRate: 2.5 },
  { x: -0.653, z: -0.084, scale: 0.322, yaw: 5.2, tone: 1, variant: 1,
    bendX: 0.024, bendZ: 0.018, swayPhase: 5.1, swayAmp: 0.048, swayRate: 2.3 },
]
export const YARD = {
  name: 'iron-mine', trees,
  tent: { variant: 'iron' as const, fabric: IRON_TENT, x: -0.204, z: -0.251, radius: 0.33, height: 0.89,
    sides: 12, poles: 6, yaw: -0.742, windowAngle: 5 * Math.PI / 6 },
  rollAngle: 1.094, scaffold: { x: -0.663, z: -0.108 },
  fence: { radius: 0.8, height: 0.19, sections: [{ from: 149, to: 220, posts: 4 }, { from: -48, to: 27, posts: 4 }] },
  patches: [
    { ...VEIN, radius: 0.307, color: C.dirt }, { ...SHAFT, radius: 0.291, color: C.dirt },
    { ...BASKET, radius: 0.214, color: C.dirt },
  ],
}
