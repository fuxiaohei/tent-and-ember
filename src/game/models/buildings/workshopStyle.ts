import { Color } from 'three/webgpu'
import { PALETTE as C } from '@src/game/models/kit/palette'
import type { TreeItem } from '@src/game/models/types'
import { IRON_TENT } from './ironYard'

export const FORGE = { x: 0.424, z: -0.175, yaw: -0.716, bed: 0.155, lintel: 0.42 }
export const ANVIL = { x: 0.282, z: 0.406, yaw: -0.69, stump: 0.151, face: 0.344 }
export const BENCH = { x: -0.389, z: 0.34, yaw: -0.981, top: 0.176, rail: 0.553 }
export const BASKET = { x: -0.003, z: 0.628, yaw: -0.686 }
export const TOOLS = ['hammer', 'axe', 'pick'] as const
export const HEAT = new Color('#ff6027')
export const COAL = new Color('#302839')
export const FIREBRICK = new Color('#a74633')

const trees: readonly TreeItem[] = [
  { x: -0.602, z: -0.298, scale: 0.395, yaw: 2.4, tone: 1, variant: 0,
    bendX: 0.018, bendZ: -0.012, swayPhase: 1.2, swayAmp: 0.036, swayRate: 2.3 },
  { x: 0.096, z: -0.645, scale: 0.477, yaw: 5.1, tone: 0, variant: 1,
    bendX: -0.022, bendZ: 0.018, swayPhase: 3.9, swayAmp: 0.046, swayRate: 2.7 },
  { x: 0.464, z: -0.519, scale: 0.308, yaw: 1.1, tone: 1, variant: 1,
    bendX: 0.014, bendZ: 0.024, swayPhase: 0.4, swayAmp: 0.05, swayRate: 2.1 },
]
export const YARD = {
  name: 'workshop', trees,
  tent: { variant: 'iron' as const, fabric: IRON_TENT, x: -0.19, z: -0.283, radius: 0.334, height: 0.856,
    sides: 12, poles: 6, yaw: -0.744, windowAngle: 5 * Math.PI / 6 },
  rollAngle: 0.968, scaffold: { x: -0.636, z: -0.232 },
  fence: { radius: 0.8, height: 0.19, sections: [{ from: 150, to: 217, posts: 4 }, { from: -54, to: 28, posts: 4 }] },
  patches: [
    { ...FORGE, radius: 0.288, color: C.dirt }, { ...ANVIL, radius: 0.236, color: C.dirt },
    { ...BENCH, radius: 0.269, color: C.dirt }, { ...BASKET, radius: 0.177, color: C.dirt },
  ],
}
