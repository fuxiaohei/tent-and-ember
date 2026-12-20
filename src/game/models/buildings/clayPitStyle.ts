import { Color } from 'three/webgpu'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { CLAY_WET } from '@src/game/models/nature/depositModel'
import type { TreeItem } from '@src/game/models/types'
import { CLAY_TENT } from './clayYard'

export const PILE = { x: -0.307, z: 0.404, yaw: -0.72 }
export const RACK = { x: 0.507, z: -0.033, yaw: -1.055 }
export const SHELVES = [0.143, 0.328]
export const BASKETS = [
  { x: 0.095, z: 0.612, radius: 0.118 }, { x: 0.323, z: 0.465, radius: 0.104 },
]
export const CLUMPS = [
  [-0.469, 0.32, 0.113], [-0.205, 0.52, 0.09], [-0.113, 0.425, 0.074],
  [-0.485, 0.489, 0.07], [-0.38, 0.56, 0.075], [-0.236, 0.627, 0.04],
  [-0.141, 0.605, 0.047], [-0.122, 0.537, 0.024], [-0.57, 0.398, 0.033],
  [0.453, 0.316, 0.034], [0.532, 0.272, 0.048], [0.514, 0.353, 0.027],
] as const
export const STEEL = new Color('#385271')
export const EDGE = new Color('#c3e5ef')

const trees: readonly TreeItem[] = [
  { x: -0.557, z: -0.398, scale: 0.49, yaw: 0.95, tone: 0, variant: 1,
    bendX: 0.02, bendZ: -0.015, swayPhase: 0.6, swayAmp: 0.04, swayRate: 2.3 },
  { x: 0.263, z: -0.59, scale: 0.51, yaw: 2.3, tone: 1, variant: 0,
    bendX: -0.018, bendZ: 0.012, swayPhase: 1.7, swayAmp: 0.035, swayRate: 2.6 },
  { x: -0.636, z: -0.091, scale: 0.307, yaw: 3.7, tone: 1, variant: 1,
    bendX: 0.03, bendZ: 0.02, swayPhase: 4.2, swayAmp: 0.05, swayRate: 2.2 },
]
export const YARD = {
  name: 'clay-pit', trees,
  tent: { variant: 'clay' as const, fabric: CLAY_TENT, x: -0.116, z: -0.252, radius: 0.37, height: 0.914, sides: 12, poles: 6,
    yaw: -0.75, windowAngle: 5 * Math.PI / 6 },
  rollAngle: 1.04, scaffold: { x: 0.355, z: -0.439 },
  fence: { radius: 0.8, height: 0.19, sections: [{ from: 151, to: 217, posts: 4 }, { from: -54, to: 23, posts: 4 }] },
  patches: [
    { ...PILE, radius: 0.303, color: CLAY_WET }, { ...RACK, radius: 0.257, color: C.dirt },
    ...BASKETS.map(b => ({ ...b, radius: b.radius * 1.48, color: C.dirt })),
  ],
}
