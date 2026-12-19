/** 四行十六穴，一穴主株与分蘖各一。 */
import { Color } from 'three/webgpu'

export interface WheatSpot {
  readonly x: number
  readonly z: number
  readonly seed: number
}

const ROWS = [-0.45, -0.15, 0.15, 0.45] as const
const COLS = [-0.45, -0.15, 0.15, 0.45] as const

export const WHEATS: readonly WheatSpot[] = ROWS.flatMap((z, row) =>
  COLS.map((x, col) => ({ x, z, seed: row * COLS.length + col })),
)

export const WHEAT = {
  height: 0.42,
  stem: 0.014,
  ear: 0.22,
  grain: new Color('#ffda60'),
  spring: new Color('#96d649'),
  shade: new Color('#4ea546'),
  sown: { mound: 0.066, leaves: 3, length: 0.085, width: 0.057, rise: 0.115 },
} as const
