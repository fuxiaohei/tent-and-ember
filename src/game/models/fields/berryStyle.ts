/**
 * 莓果田的布局：一格六边形苗床，床上按六边形排开七丛莓 —— 中间一丛、外面一圈六丛。
 * 四茬（播种 / 成长 / 结果 / 收获完）共用这一份位置与苗床，只有植株自己变。
 *
 * 不堆垄、不围栏：田就是一床翻过的土，植株按六边形站开，
 * 一格的作物不求多，七丛看得清叶、果就够。
 */
import { HEX_CORNERS } from '@src/game/core/hex/coords'

export const BED = {
  /** 外沿半径：格子的外接圆是 1，留一圈草 */
  radius: 0.9,
  /** 床边收进来的那一圈多宽 */
  edge: 0.045,
  /** 床沿压起来多高 */
  lip: 0.02,
} as const

/** 一丛莓：位置（以格心为原点）与随机种子 —— 种子的高矮、朝向、果位置都从它来 */
export interface BushSpot {
  readonly x: number
  readonly z: number
  readonly seed: number
}

/** 外圈的半径：离格心半格，叶子再长也够得一格边 */
const RING = 0.5

/** 七丛莓：中间一丛 + 外圈六丛（每 60° 一丛，错开 30° 躲开六条边） */
export const BUSHES: readonly BushSpot[] = [
  { x: 0, z: 0, seed: 0 },
  ...Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI / 6 + (index / 6) * Math.PI * 2
    return { x: Math.cos(angle) * RING, z: Math.sin(angle) * RING, seed: index + 1 }
  }),
]

/** 一丛莓的形体：多高、几根茎、几片叶、几颗果（四茬只动这几个数） */
export const BUSH = {
  height: 0.38,
  stems: 3,
  leaves: 10,
  leafLength: 0.1,
  leafWidth: 0.062,
  /** 三串果，每串两颗 —— 果都是圆粒，挂在叶层外沿才好看清 */
  berries: 6,
  /** 株心那团深色叶：叶子都是薄片，靠它把一丛莓撑出体积（上下两团） */
  cores: [
    { radius: 0.062, height: 0.07, rise: 0 },
    { radius: 0.045, height: 0.07, rise: 0.055 },
  ],
  /** 播种态：一小堆土 + 几片刚破土的芽（比一撮芝麻看得清，又不至于长成植株） */
  sown: { mound: 0.05, leaves: 4, length: 0.075, width: 0.048, rise: 0.085 },
  /** 成长态：还没结果，比结果态矮一截 */
  growing: { scale: 0.84 },
  /** 收获完：一半叶子褪成枯黄、叶尖垂下去，另一半还绿着；枝上不带果 */
  wilted: { scale: 0.92, leaves: 8, droop: 0.045, leavesOnGround: 2 },
} as const

/** 苗床的六个角：照格子的方向摆 */
export const BED_CORNERS: readonly { readonly x: number; readonly z: number }[] = HEX_CORNERS.map(
  (point) => ({ x: point.x * BED.radius, z: point.z * BED.radius }),
)

/** 往里收一圈的六个角（床边那一圈用） */
export function bedInsetCorners(inset: number): readonly { readonly x: number; readonly z: number }[] {
  return BED_CORNERS.map((point) => ({
    x: point.x * (1 - inset / BED.radius),
    z: point.z * (1 - inset / BED.radius),
  }))
}
