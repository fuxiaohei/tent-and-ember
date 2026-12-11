/**
 * 小麦田的布局：一格苗床上四行十六穴小麦，每穴主株加分蘖两株 —— 四茬（播种 / 成长 / 结果 / 收获完）
 * 共用这份位置与苗床，只有植株自己变。
 *
 * 小麦的辨识度是「密」与「沉甸甸的大穗」：秆比玉米细、矮一头（秆 0.44，
 * 玉米 0.68，莓果丛 0.38），三十二株挤成一片，翠绿的长叶间顶着夸张的大麦穗。
 * 行距株距都是 0.35，站成整齐的点阵，种子只用来抖高矮、倾角与穗的低头方向。
 */
export interface WheatSpot {
  readonly x: number
  readonly z: number
  readonly seed: number
}

/** 四行小麦的 z：行距 0.35，最外两行压在床边以内 */
const ROWS = [-0.52, -0.17, 0.17, 0.52] as const

/** 一行四穴的 x：穴距 0.35，四行四列共十六穴 */
const COLS = [-0.52, -0.17, 0.17, 0.52] as const

/** 十六穴小麦：行优先排下来，种子只用来抖高矮、倾角与穗向 */
export const WHEATS: readonly WheatSpot[] = ROWS.flatMap((z, row) =>
  COLS.map((x, col) => ({ x, z, seed: row * COLS.length + col })),
)

/** 一株小麦的形体：多高、几片叶、麦穗多长（四茬只动这几个数） */
export const WHEAT = {
  /** 结果态秆高：比莓果丛高一截、比玉米矮一头（玉米 0.68，莓果丛 0.38）；大麦穗另接在秆顶 */
  height: 0.44,
  /** 秆的底半径：细秆，往上收到七成 */
  stem: 0.011,
  leaves: 3,
  /**细长的麦叶：长是宽的十倍，一条条垂下来 */
  leafLength: 0.2,
  leafWidth: 0.022,
  /** 麦穗：从秆顶再接出来的一截，个头刻意做大 —— 一格麦田里一眼就看见它 */
  ear: 0.2,
  /** 穗的低头量：轴偏离竖直多少 */
  earNod: 0.35,
  /** 每穗的麦芒根数与长 */
  awns: 3,
  awn: 0.09,
  /** 成长态：抽到结果态六成高，还没抽穗 */
  growing: { scale: 0.6, leaves: 3 },
  /** 播种态：一小堆土 + 三片嫩芽 + 两粒麦种 */
  sown: { mound: 0.05, leaves: 3, length: 0.1, width: 0.042, rise: 0.09 },
  /** 收获完：贴地的麦茬、两铺倒下的麦秸与落在地上的干叶 */
  harvested: { stump: 0.11, fallen: 2, leavesOnGround: 4 },
} as const
