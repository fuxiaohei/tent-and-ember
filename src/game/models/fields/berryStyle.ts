/** 七丛莓果：中间一丛，外圈六丛。 */
import { Color } from 'three/webgpu'
import { TAU } from '@src/game/models/kit/geometry'

export interface BushSpot {
  readonly x: number
  readonly z: number
  readonly seed: number
}

export const BUSHES: readonly BushSpot[] = [
  { x: 0, z: 0, seed: 0 },
  ...Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI / 6 + (index / 6) * TAU
    return { x: Math.cos(angle) * 0.5, z: Math.sin(angle) * 0.5, seed: index + 1 }
  }),
]

export const BUSH = {
  height: 0.34,
  sown: { mound: 0.084, leaves: 4, length: 0.12, width: 0.1, rise: 0.088 },
  berries: 4,
  radius: 0.079,
  leaf: new Color('#69bc46'),
  shade: new Color('#32844b'),
  red: new Color('#ff4054'),
  blush: new Color('#ff6860'),
  shadow: new Color('#ca2447'),
} as const
