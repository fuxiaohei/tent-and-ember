/**
 * 伐木场的木头与自然小件：原木堆、板堆、树桩。
 *
 * 只往调用方给的数组里推顶点，不建几何、不含材质；明暗按三角形法线烘进顶点色。
 * 图元（圆柱、方板、圆锥、圆盘）取自 `kit/primitives.ts`，这里只管怎么把它们拼成伐木场要的样子。
 */
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushLog,
  pushPlaneDisc,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { localFrame, wobble, type Vec3 } from '@src/game/models/kit/geometry'

const C = PALETTE

/** 原木堆的落位：中心、朝向（`yaw` 后局部 z 是原木的长向）、每排根数、长度与半径 */
export interface LogStackSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly rows: readonly number[]
  readonly length: number
  readonly radius: number
  readonly core?: boolean
}

/** 原木堆的一排：`row` 从落地那排往上数 —— 施工动画一排一排码时用 */
export function pushLogStackRow(
  positions: number[],
  colors: number[],
  spot: LogStackSpot,
  row: number,
): void {
  const count = spot.rows[row]
  if (count === undefined) return
  const place = localFrame(spot.x, spot.z, spot.yaw)
  const pitch = spot.radius * 2
  const lift = spot.radius * 1.74
  const y = BASE_Y + spot.radius + row * lift
  for (let index = 0; index < count; index++) {
    const lx = (index - (count - 1) / 2) * pitch
    const [fx, fz] = place(lx, -spot.length / 2)
    const [tx, tz] = place(lx, spot.length / 2)
    pushLog(positions, colors, [fx, y, fz], [tx, y, tz], spot.radius, 7, (index + row) % 2 === 0 ? C.bark : C.wood, spot.core ?? false)
  }
}

/**
 * 原木堆：每排的原木沿局部 z 躺着、梢头朝外，上一排卡进下一排的沟里，
 * 每排居中码。`rows` 给每排几根，[4, 3] 就码成一个圆角的垛。
 */
export function pushLogStack(positions: number[], colors: number[], spot: LogStackSpot): void {
  spot.rows.forEach((_, row) => pushLogStackRow(positions, colors, spot, row))
}

/** 板堆的落位：中心、朝向（长边沿局部 x）、层数、一块板的长与宽 */
export interface PlankStackSpot {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly layers: number
  readonly length: number
  readonly width: number
}

const PLANK_THICKNESS = 0.024

export function plankStackHeight(layers: number): number {
  return layers > 0 ? 0.002 + PLANK_THICKNESS * layers + 0.003 * (layers - 1) : 0
}

/** 板堆的一层：`layer` 从底往上数 —— 施工动画一层层码时用 */
export function pushPlankStackLayer(
  positions: number[],
  colors: number[],
  spot: PlankStackSpot,
  layer: number,
): void {
  if (layer < 0 || layer >= spot.layers) return
  const jitter = (wobble(layer, 21) - 0.5) * 0.014
  pushSlab(
    positions,
    colors,
    [spot.x + jitter, BASE_Y + plankStackHeight(layer + 1) - PLANK_THICKNESS / 2, spot.z - jitter],
    [spot.length, PLANK_THICKNESS, spot.width],
    spot.yaw,
    layer % 2 === 0 ? C.woodLight : C.endGrain,
  )
}

/**
 * 板堆：锯开的薄板一层层码起来，每层错开一点点、深浅木色交替 ——
 * 侧棱是一排整齐的窄条，才读得出是「锯好的料」不是一摞原木。
 */
export function pushPlankStack(positions: number[], colors: number[], spot: PlankStackSpot): void {
  for (let layer = 0; layer < spot.layers; layer++) {
    pushPlankStackLayer(positions, colors, spot, layer)
  }
}

/**
 * 树桩：一截矮六棱 + 根部外撇的短锥，顶面一圈年轮与芯。
 * 外撇的根是「锯掉的树」而不是「摆着的墩子」的记号。
 */
export function pushStump(
  positions: number[],
  colors: number[],
  x: number,
  z: number,
  radius: number,
  height: number,
): void {
  pushCone(positions, colors, x, z, radius * 1.3, BASE_Y * 0.5, radius * 1.1, 6, C.bark)
  pushBeam(positions, colors, [x, BASE_Y * 0.5, z], [x, BASE_Y + height, z], radius, C.bark, 6)
  const top: Vec3 = [x, BASE_Y + height + 0.001, z]
  pushPlaneDisc(positions, colors, top, [0, 1, 0], radius * 0.85, 6, C.endGrain)
  pushPlaneDisc(positions, colors, top, [0, 1, 0], radius * 0.36, 5, C.woodDark)
}
