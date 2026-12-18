/**
 * 石院居所（居所升级）的附属格布局：还是住人的院子 —— 一中一小两顶帐篷住下更多人，
 * 菜圃、晾衣绳、长凳、水桶、坐木这些过日子的家当摆满一格。
 * 「石」落在围栏上：主格与院子的围栏都换大帐建镇那套石矮栏（暖中深石，不垒石块）。
 *
 * 主格原样是居住营地（构件从 `residenceModel` 借），只把围栏换成石矮栏；
 * 帐篷布色不换，院中两顶帐篷才用偏石灰的麻布。
 * 尺寸按一格地（`HEX_SIZE = 1`）量：中帐 0.25 / 0.6、小帐 0.17 / 0.42，
 * 都比主帐（0.86）矮一截，主次一眼分得出。
 *
 * 数值只写一份；构件画法在 `stoneResidenceModel.ts`，共用图元在 `kit/`。
 */
import { Color } from 'three/webgpu'
import { PALETTE } from '@src/game/models/kit/palette'
import { TILE_STEP_X } from '@src/game/models/kit/geometry'
import type { TreeItem } from '@src/game/models/types'
import type { TentShape } from '@src/game/models/parts/tentModel'
import { tentFabricOf, type TentFabric } from '@src/game/models/parts/tentPalette'

/** 隔壁那格的格心：主格是格心原点（与另两座院子同一格位） */
export const ANNEX_X = TILE_STEP_X

/**
 * 院中两顶帐篷的麻布偏石灰，拼片和赤陶织带比居住营地深一档。
 */
export const STONE_RESIDENCE_TENT: TentFabric = tentFabricOf({
  canvas: new Color('#e6d4b4'),
  canvasShade: new Color('#c9a87e'),
  canvasDeep: new Color('#a07a55'),
  accent: [new Color('#d67846'), new Color('#6d9c8a')],
  trim: new Color('#ffe0a0'),
  band: new Color('#b55432'),
  rope: PALETTE.rope,
})

/** 中帐：院子里住人的主力，门朝着院心 */
export const MID_TENT: TentShape = {
  x: ANNEX_X - 0.3,
  z: -0.3,
  radius: 0.25,
  height: 0.6,
  sides: 12,
  poles: 6,
  yaw: 0.5,
}

/** 小帐：孩子的那顶，门与中帐错开 */
export const SMALL_TENT: TentShape = {
  x: ANNEX_X + 0.34,
  z: -0.24,
  radius: 0.17,
  height: 0.42,
  sides: 12,
  poles: 6,
  yaw: -0.2,
}

/** 菜圃：矮木框里两行菜，院子自己开的火 */
export const PLOT = { x: ANNEX_X + 0.12, z: 0.42, w: 0.36, d: 0.26, yaw: -0.2 } as const

/** 晾架：X 撑挑一根晾杆，布搭在杆上 —— 跟主格的 T 柱晾衣绳不是一样活 */
export const ANNEX_RACK = {
  x: ANNEX_X - 0.42,
  z: 0.3,
  yaw: -0.785,
  width: 0.416,
} as const

/** 折角石凳：两段石面拼个直角，围着菜地角上坐 */
export const ANNEX_BENCH = { x: ANNEX_X + 0.42, z: 0.16, yaw: -1.35 } as const

/** 陶水缸：浇菜的水，大肚收口的缸，不是主格那种圆木桶 */
export const ANNEX_JAR = { x: ANNEX_X + 0.56, z: -0.42, radius: 0.092, height: 0.184 } as const

/** 坐木：一截立着的短圆木墩，院心歇脚 */
export const STUMP = { x: ANNEX_X + 0.02, z: 0.06 } as const

/** 院子的地：帐篷、菜圃、晾架、石凳脚下各垫一片踩实的土 */
export const YARD_GROUND: readonly { readonly x: number; readonly z: number; readonly radius: number; readonly bias: number; readonly seed: number }[] = [
  { x: MID_TENT.x, z: MID_TENT.z, radius: 0.34, bias: 1, seed: 3 },
  { x: SMALL_TENT.x, z: SMALL_TENT.z, radius: 0.24, bias: 1, seed: 5 },
  { x: PLOT.x, z: PLOT.z, radius: 0.26, bias: 1, seed: 7 },
  { x: ANNEX_RACK.x, z: ANNEX_RACK.z, radius: 0.2, bias: 1, seed: 9 },
]

/**
 * 院里的两棵松：贴栏角站，一高一矮，
 * 石院居所自家的摆位，不与主格那三棵重复。
 */
export const ANNEX_TREES: readonly TreeItem[] = [
  {
    x: ANNEX_X + 0.62,
    z: -0.56,
    scale: 0.42,
    yaw: 3.6,
    tone: 1,
    variant: 0,
    bendX: -0.02,
    bendZ: 0.012,
    swayPhase: 2.1,
    swayAmp: 0.04,
    swayRate: 2.4,
  },
  {
    x: ANNEX_X + 0.68,
    z: 0.52,
    scale: 0.32,
    yaw: 0.9,
    tone: 0,
    variant: 1,
    bendX: 0.024,
    bendZ: -0.018,
    swayPhase: 4.7,
    swayAmp: 0.048,
    swayRate: 2.8,
  },
]
