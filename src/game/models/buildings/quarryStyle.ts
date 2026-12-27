import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { WOOD_FENCE } from '@src/game/models/kit/fence'
import { localFrame } from '@src/game/models/kit/geometry'
import { canvasRollSpot } from '@src/game/models/parts/tentFrame'
import { tentFabricOf } from '@src/game/models/parts/tentPalette'
import type { TreeItem } from '@src/game/models/types'

export const TENT = {
  x: -0.114, z: -0.246, radius: 0.374, height: 0.92, sides: 12, poles: 6,
  yaw: -0.73, windowAngle: 5 * Math.PI / 6,
}
export const QUARRY_TENT = tentFabricOf({
  canvas: new Color('#fff8df'), canvasShade: new Color('#87d6f6'), canvasDeep: new Color('#335492'),
  trim: new Color('#ffcf54'), band: new Color('#317fc1'), rope: PALETTE.rope,
})
export const ROLL_ANGLE = 0.99
export const ROLL_SPOT = canvasRollSpot(TENT, ROLL_ANGLE)
export const SCAFFOLD = { x: 0.323, z: -0.288 }
export const FENCE_TONE = { ...WOOD_FENCE, girth: 1.45, cap: PALETTE.endGrain }
export const FENCE = {
  radius: 0.8, height: 0.19,
  sections: [{ from: 151, to: 221, posts: 4 }, { from: -57, to: 20, posts: 4 }],
}

export const STONE = {
  face: new Color('#b2c2d4'), cut: new Color('#e1ebee'), shade: new Color('#8797b2'),
  root: new Color('#667694'), iron: new Color('#344663'),
}
export const BOULDER = { x: -0.306, z: 0.414, yaw: -0.67, height: 0.254 }
export const STACK = { x: 0.522, z: -0.039, yaw: -1.04 }
export const CART = { x: 0.206, z: 0.555, yaw: -0.59 }

export interface BlockSpot {
  readonly x: number
  readonly z: number
  readonly y: number
  readonly yaw: number
  readonly w: number
  readonly h: number
  readonly d: number
}

export function stoneStack(spot: typeof STACK): BlockSpot[] {
  const place = localFrame(spot.x, spot.z, spot.yaw)
  const w = 0.145, h = 0.096, d = 0.172
  return [3, 3, 2, 1].flatMap((count, row) => Array.from({ length: count }, (_, i) => {
    const [x, z] = place((i - (count - 1) / 2) * (w + 0.006), 0)
    return { x, z, y: row * h, w, h, d, yaw: spot.yaw }
  }))
}
export const BLOCKS = stoneStack(STACK)

export const PATCHES = [
  { ...BOULDER, radius: 0.303 }, { ...STACK, radius: 0.259 }, { ...CART, radius: 0.216 },
]
export const CHIPS = [
  [-0.55, 0.354, 0.042], [-0.5, 0.508, 0.051], [-0.424, 0.6, 0.034], [-0.301, 0.63, 0.055],
  [-0.215, 0.666, 0.042], [-0.12, 0.55, 0.028], [-0.138, 0.59, 0.033], [-0.075, 0.46, 0.042],
  [0.51, 0.239, 0.048], [0.478, 0.305, 0.028], [0.588, 0.174, 0.034],
] as const
export const TREES: readonly TreeItem[] = [
  { x: -0.511, z: -0.473, scale: 0.518, yaw: 0.8, tone: 0, variant: 1,
    bendX: 0.02, bendZ: -0.015, swayPhase: 0.6, swayAmp: 0.04, swayRate: 2.3 },
  { x: 0.285, z: -0.565, scale: 0.5, yaw: 2.3, tone: 1, variant: 0,
    bendX: -0.018, bendZ: 0.012, swayPhase: 1.7, swayAmp: 0.035, swayRate: 2.6 },
  { x: -0.63, z: -0.115, scale: 0.294, yaw: 3.7, tone: 1, variant: 1,
    bendX: 0.03, bendZ: 0.02, swayPhase: 4.2, swayAmp: 0.05, swayRate: 2.2 },
]
