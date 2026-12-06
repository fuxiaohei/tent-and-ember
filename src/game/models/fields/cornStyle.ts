/**
 * 玉米田的布局：一格苗床，床上三行三列共九株玉米 —— 四茬（播种 / 成长 / 结果 / 收获完）
 * 共用这份位置与苗床，只有植株自己变。
 *
 * 玉米的辨识度就是「高」：结果态 0.68 高（莓果丛 0.38，帐篷 0.8~0.9），收获完被齐根割倒、只剩贴地的茬子。
 * 九株三行三列站开，从任何角度看都是一块玉米地，而不是一堆绿草。
 */
export interface CornSpot {
  readonly x: number
  readonly z: number
  readonly seed: number
}

/** 三行玉米的 z：行距 0.5，最外两行正好压在床边以内 */
const ROWS = [-0.5, 0, 0.5] as const

/** 一行三株的 x：株距 0.52，叶子再长也在一格之内 */
const COLS = [-0.52, 0, 0.52] as const

/** 九株玉米：行优先排下来，种子只用来抖高矮、叶向与果位 */
export const CORNS: readonly CornSpot[] = ROWS.flatMap((z, row) =>
  COLS.map((x, col) => ({ x, z, seed: row * COLS.length + col })),
)

/** 一株玉米的形体：多高、几片叶、棒挂在哪（四茬只动这几个数） */
export const CORN = {
  /** 结果态株高：比莓果丛高一截，又压在一顶帐篷之下（帐篷 0.8~0.9） */
  height: 0.68,
  /** 茎的底半径：往上收到一半 */
  stem: 0.021,
  leaves: 10,
  leafLength: 0.27,
  leafWidth: 0.08,
  /** 玉米棒挂在株高的几成处；棒做到比真玉米大一圈 —— 示意用，一格地里先看清是玉米 */
  cobAt: 0.5,
  cobLength: 0.19,
  /** 顶端雄穗的分叉长 */
  tassel: 0.07,
  /** 成长态：抽到结果态六成高，还没挂棒 */
  growing: { scale: 0.62, leaves: 6 },
  /** 播种态：一小堆土 + 三片宽叶的嫩芽 + 两粒没发芽的玉米种 */
  sown: { mound: 0.055, leaves: 3, length: 0.13, width: 0.062, rise: 0.11 },
  /** 收获完：贴地的茬子、两杆倒下的秸秆与落在地上的干叶 */
  harvested: { stump: 0.16, fallen: 2, leavesOnGround: 5 },
} as const
