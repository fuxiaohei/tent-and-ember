import { Color } from 'three/webgpu'
import { PALETTE as C } from '@src/game/models/kit/palette'
import type { TreeItem } from '@src/game/models/types'
import { CLAY_TENT } from './clayYard'

export const KILN = { x: 0.279, z: -0.212, yaw: -0.732, radius: 0.33, shoulder: 0.38, top: 0.816 }
export const BRICK = {
  foot: new Color('#9c3927'), joint: new Color('#b74930'), body: new Color('#e55a39'),
  light: new Color('#fa8050'), arch: new Color('#ffe59c'), archShade: new Color('#ffb866'),
  soot: new Color('#442636'),
}
export const LOGS = { x: 0.338, z: 0.534, yaw: -0.66, length: 0.237, rows: [2, 1], radius: 0.053, core: true }
export const STACK = { x: -0.465, z: 0.276, yaw: -0.85 }
export const COURSES = [3, 3, 3, 2, 1]
export const TRAY = { x: -0.07, z: 0.552, yaw: -0.41, height: 0.039 }
export const RAW_ROWS = [-0.057, 0.057]
export const BARREL = { x: 0.056, z: 0.22, radius: 0.094, height: 0.186, top: 'water' } as const
export const MUD = { x: -0.167, z: 0.173 }

const trees: readonly TreeItem[] = [
  { x: -0.068, z: -0.658, scale: 0.463, yaw: 1.7, tone: 0, variant: 1,
    bendX: -0.02, bendZ: 0.014, swayPhase: 0.9, swayAmp: 0.042, swayRate: 2.2 },
  { x: 0.327, z: -0.626, scale: 0.35, yaw: 0.3, tone: 1, variant: 0,
    bendX: 0.02, bendZ: -0.016, swayPhase: 3.1, swayAmp: 0.034, swayRate: 2.5 },
  { x: -0.678, z: 0.004, scale: 0.362, yaw: 4.4, tone: 1, variant: 1,
    bendX: 0.026, bendZ: 0.02, swayPhase: 5.2, swayAmp: 0.05, swayRate: 2.8 },
]
export const YARD = {
  name: 'brick-kiln', trees,
  tent: { variant: 'clay' as const, fabric: CLAY_TENT, x: -0.337, z: -0.246, radius: 0.27, height: 0.663, sides: 12, poles: 6,
    yaw: -0.385, windowAngle: 5 * Math.PI / 6 },
  rollAngle: 1.12, scaffold: { x: -0.604, z: 0.166 },
  fence: { radius: 0.8, height: 0.19, sections: [{ from: 151, to: 224, posts: 4 }, { from: -54, to: 12, posts: 4 }] },
  patches: [
    { ...KILN, radius: 0.399, color: C.dirt }, { ...STACK, radius: 0.233, color: C.dirt },
    { ...TRAY, radius: 0.239, color: C.dirt }, { ...LOGS, radius: 0.202, color: C.dirt },
    { ...BARREL, radius: 0.163, color: C.dirt }, { ...MUD, radius: 0.141, color: C.dirt },
  ],
}
