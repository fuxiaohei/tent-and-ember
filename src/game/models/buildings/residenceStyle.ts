import { Color } from 'three/webgpu'
import { PALETTE as C } from '@src/game/models/kit/palette'
import { WOOD_FENCE, type FenceShape } from '@src/game/models/kit/fence'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'

export const TENT = {
  x: -0.045, z: -0.195, radius: 0.384, height: 0.878, sides: 12, poles: 6,
  yaw: -0.37, windowAngle: 2.47,
} satisfies TentShape
export const SMALL_TENT = {
  x: -0.496, z: 0.23, radius: 0.21, height: 0.468, sides: 10, poles: 4, yaw: -0.28,
} satisfies TentShape
export const ROLL_ANGLE_MAIN = 0.61
export const ROLL_ANGLE_SMALL = -1.88

export const RESIDENCE_TENT = tentFabricOf({
  canvas: new Color('#fff6df'), canvasShade: new Color('#ffd497'), canvasDeep: new Color('#b54736'),
  accent: [new Color('#ffb35e'), new Color('#ffdb9c')],
  trim: new Color('#ffcd46'), band: new Color('#e3503f'), rope: C.rope,
})
export const CHILD_FABRIC = tentFabricOf({
  canvas: RESIDENCE_TENT.canvas, canvasShade: new Color('#80cbb7'), canvasDeep: new Color('#27766f'),
  accent: [new Color('#48b7a5'), new Color('#91dbc2')],
  trim: C.trim, band: new Color('#177b78'), rope: C.rope,
})

export const FENCE = {
  radius: 0.806, height: 0.19,
  sections: [{ from: 158, to: 224, posts: 4 }, { from: -34, to: 27, posts: 4 }],
} satisfies FenceShape
export const FENCE_TONE = { ...WOOD_FENCE, girth: 1.45, post: C.bark, cap: C.endGrain }

export const LINE = {
  from: { x: 0.477, z: 0.301 }, to: { x: 0.647, z: -0.263 }, height: 0.408,
  cloths: [
    { t: 0.172, length: 0.154, color: C.pennant, stripe: C.trim, shirt: false },
    { t: 0.5, length: 0.212, color: C.trim, stripe: RESIDENCE_TENT.band, shirt: true },
    { t: 0.828, length: 0.175, color: CHILD_FABRIC.accent[0], stripe: C.trim, shirt: false },
  ],
} as const
export const BARREL = { x: 0.49, z: 0.498, radius: 0.104, height: 0.177 } as const
export const BENCH = { x: 0.204, z: 0.576, yaw: -1.43, width: 0.308 } as const
export const HEARTH = { x: -0.156, z: 0.532, radius: 0.153 } as const
export const TREES: readonly TreeItem[] = [
  { x: -0.54, z: -0.414, scale: 0.54, yaw: 0.7, tone: 0, variant: 1, bendX: 0.02, bendZ: -0.015, swayPhase: 0.6, swayAmp: 0.04, swayRate: 2.3 },
  { x: 0.43, z: -0.504, scale: 0.46, yaw: 2.1, tone: 1, variant: 0, bendX: -0.018, bendZ: 0.012, swayPhase: 1.8, swayAmp: 0.035, swayRate: 2.6 },
  { x: -0.234, z: -0.68, scale: 0.35, yaw: 3.8, tone: 1, variant: 1, bendX: 0.03, bendZ: 0.02, swayPhase: 4.2, swayAmp: 0.05, swayRate: 2.2 },
]
