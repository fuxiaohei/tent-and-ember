/** 卷心菜按三行十二穴排开，外侧两行随床沿收窄。 */
import { Color } from 'three/webgpu'

export interface CabbageSpot {
  readonly x: number
  readonly z: number
  readonly seed: number
}

const ROWS = [-0.405, 0, 0.405] as const
const COLS = [-0.54, -0.18, 0.18, 0.54] as const

export const CABBAGES: readonly CabbageSpot[] = ROWS.flatMap((z, row) =>
  COLS.map((x, col) => ({ x: z === 0 ? x : x * 0.91, z, seed: row * COLS.length + col })),
)

export const CABBAGE = {
  head: 0.223,
  headWidth: 0.146,
  leaf: new Color('#66bb50'),
  shade: new Color('#319354'),
  heart: new Color('#e1f99a'),
  wrap: new Color('#9edc57'),
  sown: { mound: 0.078, leaves: 2, length: 0.108, width: 0.115, rise: 0.079 },
} as const
