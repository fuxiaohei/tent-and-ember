import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { WOOD_FENCE, type FenceShape } from '@src/game/models/kit/fence'
import { canvasRollSpot, type TentShape } from '@src/game/models/parts/tentModel'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'
import type { TreeItem } from '@src/game/models/types'

export const MARKET_TENT = tentFabricOf({
  canvas: new Color('#fff4d1'), canvasShade: new Color('#ffce53'), canvasDeep: new Color('#c03b34'),
  trim: new Color('#ffe58b'), band: new Color('#e84b41'), rope: PALETTE.rope,
  accent: [new Color('#ffb426'), new Color('#ffcd38')],
})
export const TENT = {
  x: -0.153, z: -0.27, radius: 0.363, height: 0.914, sides: 12, poles: 6,
  yaw: -0.75, windowAngle: 0.50,
} satisfies TentShape
export const ROLL_ANGLE = 0.82
export const ROLL_SPOT = canvasRollSpot(TENT, ROLL_ANGLE)
export const SCAFFOLD = { x: 0.33, z: -0.112 }

// 摊面伸出前檐，俯视时果子露在棚外。
export const STALL = {
  x: -0.142, z: 0.419, yaw: -0.64, halfWidth: 0.224, halfDepth: 0.106,
  eave: 0.437, ridge: 0.542, span: 0.274, hem: 0.071, counterY: 0.172, counterZ: 0.175,
  fruit: [PALETTE.fruit, PALETTE.pennant, PALETTE.sprout],
}
export const FIRE = { x: 0.517, z: 0.28, baseY: 0.06 }
export const SIGNPOLE = { x: 0.477, z: -0.397, height: 1.028, length: 0.41, yaw: -3.04 }
export const CRATE = { x: 0.612, z: -0.087, size: 0.219, yaw: -0.55, y: 0 }
export const BASKETS = [
  { x: 0.245, z: 0.654, radius: 0.113, height: 0.13, produce: 0, fruit: PALETTE.pennant },
  { x: -0.624, z: 0.033, radius: 0.105, height: 0.123, produce: 0, fruit: PALETTE.sprout },
] as const
export const FENCE_TONE = { ...WOOD_FENCE, girth: 1.4, cap: PALETTE.endGrain }
export const FENCE = {
  radius: 0.796, height: 0.18,
  sections: [{ from: 158, to: 232, posts: 4 }, { from: 244, to: 322, posts: 4 }],
} satisfies FenceShape
export const TREES: readonly TreeItem[] = [
  { x: -0.61, z: -0.205, scale: 0.52, yaw: 0.7, tone: 0, variant: 1,
    bendX: 0.02, bendZ: -0.015, swayPhase: 0.5, swayAmp: 0.04, swayRate: 2.3 },
  { x: 0.257, z: -0.59, scale: 0.456, yaw: 2.2, tone: 1, variant: 0,
    bendX: -0.018, bendZ: 0.012, swayPhase: 1.9, swayAmp: 0.035, swayRate: 2.6 },
  { x: -0.462, z: -0.523, scale: 0.32, yaw: 3.9, tone: 1, variant: 1,
    bendX: 0.03, bendZ: 0.02, swayPhase: 4.1, swayAmp: 0.05, swayRate: 2.2 },
]
