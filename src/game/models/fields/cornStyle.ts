/**
 * 玉米田的布局：一格苗床，床上三行三列共九株玉米 —— 四茬（播种 / 成长 / 结果 / 收获完）
 * 共用这份位置与苗床，只有植株自己变。
 *
 * 结果态秆高 0.68，收获后留一截秸秆。
 */
import { Color } from 'three/webgpu'

export interface CornSpot {
  readonly x: number
  readonly z: number
  readonly seed: number
}

const ROWS = [-0.41, 0, 0.41] as const
const COLS = [-0.43, 0, 0.43] as const

/** 九株玉米：行优先排下来，种子只用来抖高矮、叶向与果位 */
export const CORNS: readonly CornSpot[] = ROWS.flatMap((z, row) =>
  COLS.map((x, col) => ({ x, z, seed: row * COLS.length + col })),
)

/** 一株玉米的形体：多高、几片叶、棒挂在哪（四茬只动这几个数） */
export const CORN = {
  /** 结果态株高：比莓果丛高一截，又压在一顶帐篷之下（帐篷 0.8~0.9） */
  height: 0.68,
  /** 茎的底半径 */
  stem: 0.031,
  leaves: 8,
  leafLength: 0.248,
  leafWidth: 0.14,
  leaf: new Color('#8ac938'),
  shade: new Color('#419346'),
  kernel: new Color('#ffe86a'),
  /** 玉米棒挂在株高的几成处；棒做到比真玉米大一圈 —— 示意用，一格地里先看清是玉米 */
  cobAt: 0.54,
  cobLength: 0.286,
  /** 顶端雄穗的分叉长 */
  tassel: 0.105,
  /** 成长态：抽到结果态六成高，还没挂棒 */
  growing: { scale: 0.62, leaves: 6 },
  sown: { mound: 0.08, leaves: 3, length: 0.125, width: 0.084, rise: 0.13 },
  /** 收获完：贴地的茬子、两杆倒下的秸秆与落在地上的干叶 */
  stump: 0.16,
} as const
