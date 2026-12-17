/**
 * 锯木场的干活区：一架锯木架扛着待锯的原木，一片框锯斜搭在锯口上，旁边码着锯好的板堆。
 *
 * 整片在 `shape.yaw` 的局部坐标里画：局部 +x 是原木的长向（左端探出一截，
 * 年轮端面朝着镜头），局部 +z 朝向镜头一侧。只用 `kit/primitives.ts` 的图元
 * （圆柱、方板）与 `lumberWood.ts` 的木头件。
 * 建造中的那一态（`pushSawmillRough`）：锯木架只立了一组、原木还躺在地上，板堆只码了底排。
 */
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushLog, pushSlab } from '@src/game/models/kit/primitives'
import { localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import { pushPlankStackLayer } from '@src/game/models/parts/lumberWood'

const C = PALETTE

/** 干活区占的那块地与朝向 */
export interface SawmillShape {
  readonly x: number
  readonly z: number
  /** 整片绕 y 转多少：原木长向是局部 x */
  readonly yaw: number
}

/** 锯木架：两组 X 架沿 x 排开，每组两根圆杆在 y≈0.12 交叉，上半的 V 扛住原木 */
const BUCK = { x: -0.05, gap: 0.12, foot: 0.08, head: 0.05, height: 0.2, radius: 0.011 } as const
/** 原木：沿 x 横在 X 架的 V 上，左端探出一截 */
const LOG = { from: -0.24, to: 0.02, y: 0.176, radius: 0.03 } as const
/** 框锯：斜搭在原木上 —— 两根立杆加一根横梁的方框，锯片从框底伸进原木的锯口里 */
const SAW = { x: -0.17, half: 0.05, radius: 0.007, railFrom: [0.23, 0.048], railTo: [0.34, 0.125] } as const
/** 板堆：锯好的板码在原木右端，板长沿 z 放 */
const PLANKS = { x: 0.09, z: 0, layers: 8, length: 0.15, width: 0.1 } as const

/** 锯木架两组 X 架与板堆层数：施工动画按这个数一件件码 */
export const SAWMILL_FRAME_COUNT = 2
export const SAWMILL_PLANK_LAYERS = PLANKS.layers

/** 局部坐标 → 世界坐标（y 不变换） */
function frameAt(shape: SawmillShape): (lx: number, ly: number, lz: number) => Vec3 {
  const place = localFrame(shape.x, shape.z, shape.yaw)
  return (lx, number, lz) => {
    const [x, z] = place(lx, lz)
    return [x, number, z]
  }
}

/** 锯木架两组 X 架：施工动画一组一组立时用 */
export function pushSawbuckFrame(
  positions: number[],
  colors: number[],
  shape: SawmillShape,
  index: number,
  frames: number = SAWMILL_FRAME_COUNT,
): void {
  if (index < 0 || index >= frames) return
  const at = frameAt(shape)
  const lx = BUCK.x + (index - (frames - 1) / 2) * BUCK.gap
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      at(lx, BASE_Y, side * BUCK.foot),
      at(lx, BUCK.height, -side * BUCK.head),
      BUCK.radius,
      side > 0 ? C.wood : C.woodLight,
      6,
      C.endGrain,
    )
  }
}

/** 锯木架：`frames` 是立起来的组数（建造态只立一组） */
function pushSawbuck(positions: number[], colors: number[], shape: SawmillShape, frames: number): void {
  for (let index = 0; index < frames; index++) {
    pushSawbuckFrame(positions, colors, shape, index, frames)
  }
}

/** 原木：横在 X 架的 V 上（建造态还躺在地上） */
function pushBuckLog(positions: number[], colors: number[], shape: SawmillShape, y: number, lz: number): void {
  const at = frameAt(shape)
  pushLog(positions, colors, at(LOG.from, y, lz), at(LOG.to, y, lz), LOG.radius, 7, C.bark, false)
}

/** 架在锯木架 V 上的那根原木：施工动画把它抬上架子时用 */
export function pushSawmillLog(positions: number[], colors: number[], shape: SawmillShape): void {
  pushBuckLog(positions, colors, shape, LOG.y, 0)
}

/** 框锯：两根立杆加一根横梁的方框斜搭着，锯片顺同一个斜度插进原木的锯口里 */
export function pushFrameSaw(positions: number[], colors: number[], shape: SawmillShape): void {
  const at = frameAt(shape)
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      at(SAW.x + side * SAW.half, SAW.railFrom[0], SAW.railFrom[1]),
      at(SAW.x + side * SAW.half, SAW.railTo[0], SAW.railTo[1]),
      SAW.radius,
      C.woodLight,
      5,
      C.endGrain,
    )
  }
  pushBeam(
    positions,
    colors,
    at(SAW.x - SAW.half, SAW.railTo[0], SAW.railTo[1]),
    at(SAW.x + SAW.half, SAW.railTo[0], SAW.railTo[1]),
    SAW.radius,
    C.wood,
    5,
  )
  pushSlab(
    positions,
    colors,
    at(SAW.x, 0.23, 0.04),
    [SAW.half - 0.008, 0.075, 0.0025],
    shape.yaw,
    C.woodDark,
    0.59,
  )
}

/** 板堆的一层：`layer` 从底往上数 —— 施工动画一层层码时用 */
export function pushPlankLayer(
  positions: number[],
  colors: number[],
  shape: SawmillShape,
  layer: number,
  layers: number = SAWMILL_PLANK_LAYERS,
): void {
  const place = localFrame(shape.x, shape.z, shape.yaw)
  const [x, z] = place(PLANKS.x, PLANKS.z)
  pushPlankStackLayer(
    positions,
    colors,
    {
      x,
      z,
      yaw: shape.yaw + Math.PI / 2,
      layers,
      length: PLANKS.length,
      width: PLANKS.width,
    },
    layer,
  )
}

/** 板堆：锯好的板码在原木右端，板长沿 z 放（端头朝着镜头一侧） */
function pushPlanks(positions: number[], colors: number[], shape: SawmillShape, layers: number): void {
  for (let layer = 0; layer < layers; layer++) {
    pushPlankLayer(positions, colors, shape, layer, layers)
  }
}

/** 整片干活区：锯木架与原木、框锯、板堆 */
export function pushSawmill(positions: number[], colors: number[], shape: SawmillShape): void {
  pushSawbuck(positions, colors, shape, 2)
  pushBuckLog(positions, colors, shape, LOG.y, 0)
  pushFrameSaw(positions, colors, shape)
  pushPlanks(positions, colors, shape, PLANKS.layers)
}

/** 建造中的干活区：锯木架只立了一组、原木还躺在地上，板堆只码了底排 */
export function pushSawmillRough(positions: number[], colors: number[], shape: SawmillShape): void {
  pushSawbuck(positions, colors, shape, 1)
  pushBuckLog(positions, colors, shape, LOG.radius, 0.16)
  pushPlanks(positions, colors, shape, 1)
}

/** 干活区脚下该压多大一块阴影：整片一块 */
export function sawmillShadowSpots(shape: SawmillShape): readonly { x: number; z: number; radius: number }[] {
  const at = frameAt(shape)
  const spot = at(0, 0, 0.02)
  return [{ x: spot[0], z: spot[2], radius: 0.55 }]
}

/** 锯口下面那摊锯末落在哪儿（世界坐标）：锯片脚下往镜头这侧淌出去一截 */
export function sawmillDustSpot(shape: SawmillShape): { readonly x: number; readonly z: number } {
  const at = frameAt(shape)
  const spot = at(SAW.x, 0, 0.07)
  return { x: spot[0], z: spot[2] }
}
