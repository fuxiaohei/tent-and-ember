/**
 * 大帐（大营的再升级）的布局：三格紧贴成一团 —— 主格居中偏西是升级的大锥帐
 * （门廊、双面幡、图腾柱、门前景塘），东邻是火塘院（大篝火、坐木、鼓、晒肉架），
 * 东南邻是帐院（一顶中帐、两顶小圆帐围出院心，晾衣绳、长凳、水桶、院心石塘过日子）。
 *
 * 围栏是折线、贴着三格团的外沿走，在角上接成一条线：后线沿主格与火塘院的
 * 北沿拉到东头，南线绕帐院的外沿一圈回到主格西南 —— **主格正面（西南那条边）
 * 开着当正门**，门廊正对它；三条格缝都敞着，是从一格串到另一格的过道。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）量：主帐 0.42 / 1.0（比大营的 0.36 / 0.88 再大一号），
 * 门廊顶 0.52、图腾柱 0.75（主帐的四分之三）、旗杆 1.32（细杆可以高过帐篷）；
 * 帐院的中帐 0.28 / 0.64（大营附属帐同档）、小圆帐 0.21 / 0.5，篝火圈 0.3 ——
 * 主帐之外的家当都比它矮一大截。
 *
 * 数值只写一份；构件的画法（门廊、篝火、坐木、鼓、晒肉架、晾衣绳、长凳）在
 * `greatCampModel.ts` 里，共用的图元在 `kit/`，围栏的折线画法在 `kit/fence.ts`。
 */
import { TILE_STEP_X } from '@src/game/models/kit/geometry'
import { PALETTE } from '@src/game/models/kit/palette'
import type { FenceLineShape, FenceTone } from '@src/game/models/kit/fence'
import type { FlagpoleShape } from '@src/game/models/parts/flagModel'
import type { TentShape } from '@src/game/models/parts/tentModel'
import type { TreeItem } from '@src/game/models/types'
import type { CampFireSpot } from '@src/game/models/buildings/campModel'

/** 主帐专属的那道金箍挂在哪一档高度（t 从裙边 0 到烟口 1）：比营地多一道，讲究一号 */
export const HOOP_T = 0.5

/**
 * 立镇后的石色：暖调中深石 —— 比淡大理石深一档、比地图矿石暖一档；
 * 冷石板灰搬进暖帆布的院子会发青发金属，暖中深才压得住又不抢戏。
 */
export const STONE_TONE = {
  dark: PALETTE.stoneDark,
  mid: PALETTE.stone,
  top: PALETTE.stoneCut,
} as const

/**
 * 立镇后的石栏色调：暖中深石，柱头点一点受光的浅石色；
 * 几何还是同一套桩 + 两道横杆，只略加粗一档 —— 不垒石块，读作「石矮栏」。
 */
export const STONE_FENCE: FenceTone = {
  post: STONE_TONE.dark,
  postAlt: STONE_TONE.mid,
  cap: STONE_TONE.top,
  railTop: STONE_TONE.mid,
  railBottom: STONE_TONE.dark,
  end: STONE_TONE.top,
  girth: 1.35,
}

/** 火塘院的格心：主格的东邻格 */
export const WING_X = TILE_STEP_X

/** 帐院的格心：主格的东南邻格（x 半步、z 一步半），与主格、火塘院两格都紧贴 */
export const YARD_X = TILE_STEP_X / 2
export const YARD_Z = 1.5

/**
 * 后线：主格与火塘院的北沿接成一条折线（主格西北 → 东北 → 火塘院西北 → 东北）。
 * 转折点都贴着格边往里收 0.06，格缝的角上穿过。
 */
export const BACK_FENCE = {
  points: [
    { x: -0.81, z: -0.47 },
    { x: 0, z: -0.94 },
    { x: 0.866, z: -0.44 },
    { x: WING_X, z: -0.94 },
    { x: 2.55, z: -0.47 },
  ],
  posts: 3,
  height: 0.18,
} satisfies FenceLineShape

/** 火塘院东沿的一小段短栏：只拦半条边，两头都开着 */
export const STUB_EAST_FENCE = {
  points: [
    { x: 2.54, z: -0.28 },
    { x: 2.54, z: 0.12 },
  ],
  posts: 3,
  height: 0.18,
} satisfies FenceLineShape

/**
 * 南线：从火塘院东南角绕帐院外沿一圈，回到主格西南角 —— 主格正面那条边
 * （两角之间）开着当正门，门廊正对它。
 */
export const SOUTH_FENCE = {
  points: [
    { x: 2.54, z: 0.5 },
    { x: 1.68, z: 0.97 },
    { x: 1.7, z: 1.95 },
    { x: YARD_X, z: 2.44 },
    { x: 0, z: 1.95 },
    { x: 0.05, z: 0.97 },
  ],
  posts: 3,
  height: 0.18,
} satisfies FenceLineShape

/** 主格西沿的一小段短栏：与火塘院东沿那截对称 */
export const STUB_WEST_FENCE = {
  points: [
    { x: -0.81, z: -0.2 },
    { x: -0.81, z: 0.2 },
  ],
  posts: 3,
  height: 0.18,
} satisfies FenceLineShape

/** 主帐：大锥帐，居中偏后，门朝 +z 对着正门；比大营的主帐再大一号 */
export const TENT: TentShape = {
  x: -0.04,
  z: -0.3,
  radius: 0.42,
  height: 1,
  sides: 12,
  poles: 6,
}

/**
 * 门廊：两根撑杆撑一块带垂感的帆布天幕，檐口压一道红腰带的幔边、
 * 两根拉绳斜牵到地钉。`backY`→`frontY` 是布面前后沿的高度，
 * `sag` 是中段比直线再垂多少 —— 垂感就靠这条弧，平着铺一块就成了板。
 */
export const PORCH = {
  x: -0.04,
  /** 两杆的横向间距之半 */
  postX: 0.26,
  /** 杆脚的 z（帐篷前沿再往前一点） */
  z: 0.28,
  height: 0.6,
  /** 布面的后沿（贴帐篷壁）与前沿（杆顶外）；抬高一档让门洞与木梯露出来 */
  backZ: -0.11,
  frontZ: 0.35,
  backY: 0.74,
  frontY: 0.56,
  /** 中段比直线再垂多少 */
  sag: 0.05,
} as const

/** 门廊双柱顶的两面小幡：旗面短、各朝外摆 */
export const PENNANTS: readonly FlagpoleShape[] = [
  { x: -0.3, z: 0.28, height: 0.62, length: 0.18, yaw: 1.05 },
  { x: 0.22, z: 0.28, height: 0.62, length: 0.18, yaw: -1.05 },
]

/** 主格门前景塘：石头围好了、柴码在塘边，还没点 —— 大篝火才是全院那一把火 */
export const HEARTH = { x: 0.54, z: 0.52, baseY: 0.06 } satisfies CampFireSpot

/** 景塘边的两根柴：劈好的，平码在塘边 */
export const HEARTH_LOGS = { x: 0.3, z: 0.76, yaw: 0.15 } as const

/** 旗杆：左前，长幡向 +x 伸出；细杆高过主帐，是全院的最高点 */
export const FLAGPOLE = { x: -0.52, z: 0.44, height: 1.32, length: 0.52, yaw: 0.78 } as const

/** 图腾柱：右前，比大营那根高一截（主帐的四分之三），兽骨脸朝正面 */
export const TOTEM = { x: 0.56, z: -0.16, height: 0.75, yaw: -0.35 } as const

/** 火塘院的大篝火：全院唯一亮着的火，火焰与光池都从这儿长 */
export const BONFIRE = { x: WING_X + 0.02, z: 0.12, baseY: 0.07 } satisfies CampFireSpot

/** 篝火边的坐木：三截短圆木墩，围着火摆 */
export const STUMPS: readonly { readonly x: number; readonly z: number; readonly yaw: number }[] = [
  { x: WING_X - 0.52, z: 0.68, yaw: 0.35 },
  { x: WING_X + 0.58, z: 0.62, yaw: -0.5 },
  { x: WING_X + 0.64, z: -0.4, yaw: 1.1 },
]

/** 鼓：立在火塘院西沿的一只木桶，两根鼓槌斜倚桶帮 */
export const DRUM = { x: WING_X - 0.64, z: -0.16, yaw: 0.4 } as const

/** 晒肉架：火塘院北沿，两柱一横杆挂三条肉 */
export const RACK = { x: WING_X + 0.08, z: -0.62, yaw: -0.12 } as const

/** 火塘院的柴垛：晒肉架西手边，劈好的柴两根一叠 */
export const WOOD_PILE = { x: WING_X - 0.34, z: -0.66, yaw: 0.3 } as const

/** 火塘院东沿的炊水桶：宴火旁总得有一桶水 */
export const FIRE_BUCKET = { x: WING_X + 0.62, z: 0.16 } as const

/**
 * 帐院的中帐：`work1` 档（大营附属帐同档），立在院心南边当一院之主，
 * 门朝院心 —— 三顶帐篷围出来的圈，门都朝着圈里。
 */
export const YARD_TENT: TentShape = {
  x: YARD_X,
  z: YARD_Z + 0.58,
  radius: 0.28,
  height: 0.64,
  sides: 12,
  poles: 5,
  yaw: Math.PI,
}

/** 帐院的两顶小圆帐：分居中帐两翼，门也朝着院心 */
export const YARD_MINIS: readonly TentShape[] = [
  {
    x: YARD_X - 0.62,
    z: YARD_Z + 0.22,
    radius: 0.21,
    height: 0.5,
    sides: 10,
    poles: 4,
    yaw: 2.05,
  },
  {
    x: YARD_X + 0.62,
    z: YARD_Z + 0.22,
    radius: 0.21,
    height: 0.5,
    sides: 10,
    poles: 4,
    yaw: -2.05,
  },
]

/** 晾衣绳：帐院北沿两根木桩拉一道绳，挂三条布（布条吃风）；往院里收，不骑在格缝上 */
export const CLOTHESLINE = {
  ax: YARD_X - 0.48,
  az: YARD_Z - 0.22,
  bx: YARD_X + 0.42,
  bz: YARD_Z - 0.3,
  height: 0.52,
  /** 绳上三条布的垂点（沿绳的参数位置） */
  strips: [0.22, 0.5, 0.78],
} as const

/** 长凳：帐院东沿一条两腿一板的木凳，朝着院心 */
export const BENCH = { x: YARD_X + 0.68, z: YARD_Z - 0.3, yaw: -0.9 } as const

/** 帐院院心的小石塘：三顶帐篷的门都朝着它 —— 围出来的圈有个答案；没点，跟主格景塘呼应 */
export const YARD_HEARTH = { x: YARD_X, z: YARD_Z + 0.32, baseY: 0.06 } satisfies CampFireSpot

/** 水桶：中帐门边一只带水的木桶 */
export const BUCKET = { x: YARD_X + 0.34, z: YARD_Z + 0.36 } as const

/**
 * 格间踏石路：从门廊前分两路 —— 一路往火塘院、一路往帐院，
 * 踩扁的散石把三格串起来，格缝不再是空地。
 */
export const STONES: readonly { readonly x: number; readonly z: number; readonly size: number }[] = [
  { x: 0.62, z: 0.62, size: 0.06 },
  { x: 0.86, z: 0.5, size: 0.052 },
  { x: 1.1, z: 0.42, size: 0.058 },
  { x: 0.3, z: 0.86, size: 0.056 },
  { x: 0.44, z: 1.06, size: 0.05 },
  { x: 0.6, z: 1.24, size: 0.062 },
  { x: 0.78, z: 1.4, size: 0.05 },
  { x: 1.32, z: 0.3, size: 0.054 },
  { x: 0.16, z: 0.7, size: 0.048 },
]

/** 栏内三棵幼树：主格沿用营地的摆位（躲开视线轴），数据与地图的林子同一套 */
export const SAPLINGS: readonly TreeItem[] = [
  {
    x: -0.56,
    z: -0.52,
    scale: 0.44,
    yaw: 0.8,
    tone: 1,
    variant: 1,
    bendX: 0.03,
    bendZ: -0.02,
    swayPhase: 0.6,
    swayAmp: 0.045,
    swayRate: 2.4,
  },
  {
    x: 0.46,
    z: -0.58,
    scale: 0.36,
    yaw: 2.4,
    tone: 1,
    variant: 0,
    bendX: -0.02,
    bendZ: 0.04,
    swayPhase: 2.1,
    swayAmp: 0.038,
    swayRate: 2.8,
  },
  {
    x: -0.62,
    z: 0.62,
    scale: 0.34,
    yaw: 4.1,
    tone: 0,
    variant: 1,
    bendX: 0.04,
    bendZ: 0.02,
    swayPhase: 4.4,
    swayAmp: 0.052,
    swayRate: 2.1,
  },
]

/** 火塘院的两棵小松：贴着外沿躲开家当 */
export const WING_TREES: readonly TreeItem[] = [
  {
    x: WING_X + 0.68,
    z: -0.64,
    scale: 0.38,
    yaw: 1.2,
    tone: 1,
    variant: 1,
    bendX: 0.03,
    bendZ: -0.02,
    swayPhase: 1.4,
    swayAmp: 0.042,
    swayRate: 2.5,
  },
  {
    x: WING_X - 0.72,
    z: -0.6,
    scale: 0.32,
    yaw: 3.3,
    tone: 0,
    variant: 0,
    bendX: -0.02,
    bendZ: 0.03,
    swayPhase: 3.8,
    swayAmp: 0.05,
    swayRate: 2.2,
  },
]

/** 帐院的两棵小松：东北与西北角各一棵 */
export const YARD_TREES: readonly TreeItem[] = [
  {
    x: YARD_X + 0.74,
    z: YARD_Z - 0.62,
    scale: 0.36,
    yaw: 2.2,
    tone: 1,
    variant: 1,
    bendX: 0.02,
    bendZ: -0.03,
    swayPhase: 5.1,
    swayAmp: 0.046,
    swayRate: 2.6,
  },
  {
    x: YARD_X - 0.78,
    z: YARD_Z - 0.34,
    scale: 0.3,
    yaw: 4.6,
    tone: 0,
    variant: 0,
    bendX: -0.03,
    bendZ: 0.02,
    swayPhase: 0.9,
    swayAmp: 0.054,
    swayRate: 2.1,
  },
]
