/**
 * 一格田的苗床：六边形床沿压深一档，往里是翻过的土。
 * 播种到收获，根脚的土色与位置保持不变。
 */
import { Color } from 'three/webgpu'
import { HEX_CORNERS } from '@src/game/core/hex/coords'
import { tri } from '@src/game/models/kit/light'
import { BASE_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushDisc } from '@src/game/models/kit/primitives'
import { buildingGeometryOf, type Vec3 } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { BuildingParts } from '@src/game/models/types'

const C = PALETTE
const LOAM = new Color('#d5ac80')
const ROOT_SOIL = new Color('#bc906a')

export const BED = {
  /** 外沿半径：格子的外接圆是 1，留一圈草 */
  radius: 0.9,
  /** 床边收进来的那一圈多宽 */
  edge: 0.045,
  /** 床沿压起来多高 */
  lip: 0.02,
} as const

/** 床面高度：植株都从这上面长出来 */
export const BED_TOP = BASE_Y + BED.lip
/** 播种那一层的厚度：种坑与土堆压在这上面 */
export const SEED_Y = BED_TOP + 0.002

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

/** 六边形顶面：从格心扇出六个三角形 */
function pushHexTop(
  positions: number[],
  colors: number[],
  corners: readonly { readonly x: number; readonly z: number }[],
  y: number,
  base: Color,
): void {
  for (let index = 0; index < corners.length; index++) {
    const a = corners[index]!
    const b = corners[(index + 1) % corners.length]!
    tri(positions, colors, [0, y, 0], [a.x, y, a.z], [b.x, y, b.z], base, 1, [0, 1, 0])
  }
}

/** 床边：一条斜边两个三角形，六条边一共十二个 */
function pushBedSides(
  positions: number[],
  colors: number[],
  a: { readonly x: number; readonly z: number },
  b: { readonly x: number; readonly z: number },
): void {
  const hint: Vec3 = [(a.x + b.x) / 2, 0, (a.z + b.z) / 2]
  tri(positions, colors, [a.x, BASE_Y, a.z], [b.x, BASE_Y, b.z], [b.x, BED_TOP, b.z], C.soilDark, 0.9, hint)
  tri(positions, colors, [a.x, BASE_Y, a.z], [b.x, BED_TOP, b.z], [a.x, BED_TOP, a.z], C.soilDark, 1, hint)
}

/** 苗床：外面一圈压深一档的床边，往里是翻过的土；床边带一圈薄薄的脸 */
export function buildField(
  name: string,
  spots: readonly { x: number; z: number; seed: number }[],
  soilRadius: number,
  shadowRadius: number,
  flex: (y: number) => number,
  plant: (positions: number[], colors: number[]) => void,
): BuildingParts {
  const positions: number[] = []
  const colors: number[] = []
  pushHexTop(positions, colors, BED_CORNERS, BED_TOP, C.soilDark)
  for (let index = 0; index < BED_CORNERS.length; index++) {
    pushBedSides(positions, colors, BED_CORNERS[index]!, BED_CORNERS[(index + 1) % BED_CORNERS.length]!)
  }
  pushHexTop(positions, colors, bedInsetCorners(BED.edge), SEED_Y, LOAM)
  for (const { x, z, seed } of spots) {
    pushDisc(positions, colors, x, z, soilRadius, 9, SEED_Y + 0.001, ROOT_SOIL, 1, seed)
  }
  const start = positions.length / 3
  plant(positions, colors)
  const shadows: number[] = []
  pushSoftShadow(shadows, spots.map(({ x, z }) => ({ x, z, radius: shadowRadius })))
  return {
    body: buildingGeometryOf(positions, colors, name, [{ start, end: positions.length / 3, flex }]),
    shadow: buildingGeometryOf(shadows, [], `${name}-shadow`),
  }
}
