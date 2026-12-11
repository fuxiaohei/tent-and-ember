/**
 * 卷心菜田的布局：一格苗床上三行十二穴卷心菜 —— 四茬（播种 / 成长 / 结果 / 收获完）
 * 共用这份位置与苗床，只有植株自己变。
 *
 * 卷心菜的辨识度是「矮胖的圆头」：整株贴地（头尖 0.28，莓果丛 0.38，玉米 0.68），
 * 浅绿近白的大菜心压在深绿外叶上，一格看过去就是一片菜园。
 * 行距 0.5、穴距 0.38，菜头一个挨一个；种子只用来抖大小、叶向与外叶的开合。
 */
export interface CabbageSpot {
  readonly x: number
  readonly z: number
  readonly seed: number
}

/** 三行卷心菜的 z：行距 0.5，最外两行正好压在床边以内 */
const ROWS = [-0.5, 0, 0.5] as const

/** 一行四穴的 x：穴距 0.38，菜头直径 0.3，一个挨一个 */
const COLS = [-0.57, -0.19, 0.19, 0.57] as const

/** 十二穴卷心菜：行优先排下来，种子只用来抖大小、叶向与外叶的开合 */
export const CABBAGES: readonly CabbageSpot[] = ROWS.flatMap((z, row) =>
  COLS.map((x, col) => ({ x, z, seed: row * COLS.length + col })),
)

/** 一株卷心菜的形体：菜头多大、几片外叶（四茬只动这几个数） */
export const CABBAGE = {
  /** 菜头的高与半径：横放的扁球，宽是高的一倍 */
  head: 0.16,
  headWidth: 0.15,
  /** 结果态的外叶：几片、多长多宽 —— 外叶宽是叶长的六成 */
  outer: 6,
  outerLength: 0.22,
  outerWidth: 0.13,
  /** 成长态：莲座叶摊开还没包头 */
  growing: { leaves: 8, length: 0.16, width: 0.09 },
  /** 播种态：一小堆土 + 两片子叶 */
  sown: { mound: 0.05, leaves: 2, length: 0.09, width: 0.05, rise: 0.1 },
  /** 收获完：贴地的割茬、三处割剩的莲座与落在地上的散叶 */
  harvested: { stump: 0.05, rosettes: 3, leavesOnGround: 5 },
} as const
