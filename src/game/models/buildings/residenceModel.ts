/**
 * 居住营地（建成态）：一顶家常大帐住人、左前一顶小帐给孩子，右前拉晾衣绳、水桶靠栏、长凳摆在两帐之间。
 *
 * 尺寸按一格地（`HEX_SIZE = 1`）算：主帐半径 0.36、高 0.86，小帐半径 0.19、高 0.47 ——
 * 小帐不到主帐的六成，主次一眼分得出；家当按四宫格视线沿轴摆，门前 45° 那条路留空。
 *
 * 与其它建筑同一套做法：两顶帐篷都复用 `tentModel.ts`，木栏复用 `kit/fence.ts`，
 * 明暗按三角形法线烘进顶点色，不依赖灯光；树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。
 * 拆成三份几何 —— 本体、阴影、门洞暖光（两顶帐篷的门都算）。全部只产出 `BufferGeometry`。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBarrel, pushBeam, pushDisc, pushLog, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { TAU, buildingGeometryOf, localFrame, polarPoint, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import { pushFence, type FenceTone, WOOD_FENCE } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges, type TentSway } from '@src/game/models/parts/tentModel'
import type { TentFabric } from '@src/game/models/parts/tentPalette'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import {
  BARREL,
  BENCH,
  FENCE,
  HEARTH,
  LINE,
  RESIDENCE_TENT,
  SMALL_TENT,
  TENT,
  TREES,
} from '@src/game/models/buildings/residenceStyle'

const C = PALETTE

/** 晾衣绳的架子：两根 T 柱之间拉一道绳 */
export function pushClotheslineFrame(positions: number[], colors: number[], line: typeof LINE): void {
  const from: Vec3 = [line.from.x, BASE_Y, line.from.z]
  const to: Vec3 = [line.to.x, BASE_Y, line.to.z]
  const dx = to[0] - from[0]
  const dz = to[2] - from[2]
  const length = Math.hypot(dx, dz)
  const ux = dx / length
  const uz = dz / length
  const top = BASE_Y + line.height

  for (const foot of [from, to]) {
    pushBeam(positions, colors, [foot[0], BASE_Y, foot[2]], [foot[0], top, foot[2]], 0.013, C.wood, 6, C.endGrain)
    // 柱顶一道短横木：绳子拴在上面，不是打个结挂在杆尖
    pushBeam(
      positions,
      colors,
      [foot[0] - ux * 0.035, top, foot[2] - uz * 0.035],
      [foot[0] + ux * 0.035, top, foot[2] + uz * 0.035],
      0.009,
      C.woodLight,
      5,
    )
  }

  // 夹子与毛巾上沿都落在同一根折线上。
  const onLine = (t: number, drop = 0, fold = 0): Vec3 => [
    from[0] + dx * t - uz * fold,
    top - 0.07 * Math.min(t, 1 - t) - drop,
    from[2] + dz * t + ux * fold,
  ]
  pushBeam(positions, colors, onLine(0), onLine(0.5), 0.005, C.rope, 4)
  pushBeam(positions, colors, onLine(0.5), onLine(1), 0.005, C.rope, 4)
}

/** 晾衣绳上的夹子与三条毛巾 */
export function pushClotheslineCloths(positions: number[], colors: number[], line: typeof LINE): void {
  const from: Vec3 = [line.from.x, BASE_Y, line.from.z]
  const to: Vec3 = [line.to.x, BASE_Y, line.to.z]
  const dx = to[0] - from[0]
  const dz = to[2] - from[2]
  const length = Math.hypot(dx, dz)
  const ux = dx / length
  const uz = dz / length
  const top = BASE_Y + line.height
  const onLine = (t: number, drop = 0, fold = 0): Vec3 => [
    from[0] + dx * t - uz * fold,
    top - 0.07 * Math.min(t, 1 - t) - drop,
    from[2] + dz * t + ux * fold,
  ]
  const hint: Vec3 = [-uz, 0, ux]
  for (const cloth of line.cloths) {
    for (const side of [-1, 1]) {
      const edge = cloth.t + side * 0.115
      const clip = cloth.t + side * 0.08
      pushSlab(positions, colors, onLine(clip), [0.012, 0.031, 0.015], Math.atan2(dz, dx), C.wood)
      const middle = (d: number) => onLine(cloth.t, d, d * 0.13)
      const hem = cloth.length - 0.016
      quadSide(positions, colors, onLine(edge, hem), middle(hem), middle(0), onLine(edge), cloth.color, 1, hint)
      quadSide(positions, colors, onLine(edge, cloth.length), middle(cloth.length), middle(hem), onLine(edge, hem), cloth.stripe, 1, hint)
    }
  }
}

function pushClothesline(positions: number[], colors: number[], line: typeof LINE): void {
  pushClotheslineFrame(positions, colors, line)
  pushClotheslineCloths(positions, colors, line)
}

/** 水桶：木桶里盛着水，桶腰两道箍、桶口一圈水面 */
export function pushWaterBarrel(positions: number[], colors: number[], spot: typeof BARREL): void {
  pushBarrel(positions, colors, { ...spot, top: 'water' })
}

/** 长凳：一张矮凳，座板下两条腿，背后一道横档 */
export function pushBench(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number; readonly width: number },
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const half = spot.width / 2
  pushSlab(positions, colors, [spot.x, BASE_Y + 0.075, spot.z], [spot.width, 0.02, 0.1], spot.yaw, C.wood)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * (half - 0.02), 0)
    pushSlab(positions, colors, [x, BASE_Y + 0.03, z], [0.023, 0.07, 0.083], spot.yaw, C.woodDark)
  }
  const [backX, backZ] = at(0, 0.05)
  pushSlab(positions, colors, [backX, BASE_Y + 0.15, backZ], [spot.width, 0.052, 0.014], spot.yaw, C.woodLight, 0.12)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * (half - 0.02), 0.045)
    pushBeam(positions, colors, [x, BASE_Y + 0.075, z], [x, BASE_Y + 0.16, z], 0.009, C.woodLight, 5)
  }
}

/** 火塘的泥地：一圈踩实的土 */
export function pushHearthDirt(positions: number[], colors: number[], spot: typeof HEARTH): void {
  pushDisc(positions, colors, spot.x, spot.z, spot.radius + 0.06, 12, PATCH_Y, C.dirt, 1, 2)
}

/** 火塘的一块围石：`index` 为八块之一 */
export function pushHearthStone(positions: number[], colors: number[], spot: typeof HEARTH, index: number): void {
  const angle = (index / 8) * TAU + 0.2
  const size = 0.034 + wobble(index, 17) * 0.012
  const [x, , z] = polarPoint(spot.x, spot.z, spot.radius, angle, 0)
  pushPebble(positions, colors, x, z, size, size * 0.9, index % 3 === 0 ? C.stoneDark : C.stone, PATCH_Y + 0.002)
}

/** 火塘的三根柴：搭成小堆 */
export function pushHearthLogs(positions: number[], colors: number[], spot: typeof HEARTH): void {
  for (let index = 0; index < 3; index++) {
    const angle = (index / 3) * TAU + 0.6
    pushLog(
      positions,
      colors,
      [spot.x + Math.cos(angle) * 0.1, PATCH_Y + 0.03, spot.z + Math.sin(angle) * 0.1],
      [spot.x - Math.cos(angle) * 0.06, PATCH_Y + 0.05, spot.z - Math.sin(angle) * 0.06],
      0.018,
      7,
      index % 2 === 0 ? C.wood : C.bark,
      false,
    )
  }
}

/** 火塘：一圈泥地、八块围石、三根搭成小堆的柴 —— 住家的灶，不点也认得出 */
export function pushHearth(positions: number[], colors: number[], spot: typeof HEARTH): void {
  pushHearthDirt(positions, colors, spot)
  for (let index = 0; index < 8; index++) pushHearthStone(positions, colors, spot, index)
  pushHearthLogs(positions, colors, spot)
}

/** 两顶帐篷、晾衣绳两柱、水桶、长凳、火塘各自的软阴影（树影由树那套自己画） */
export const RESIDENCE_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  smallTent: { x: SMALL_TENT.x, z: SMALL_TENT.z, radius: 0.42 },
  lineFrom: { x: LINE.from.x, z: LINE.from.z, radius: 0.12 },
  lineTo: { x: LINE.to.x, z: LINE.to.z, radius: 0.12 },
  barrel: { x: BARREL.x, z: BARREL.z, radius: 0.26 },
  bench: { x: BENCH.x, z: BENCH.z, radius: 0.24 },
  hearth: { x: HEARTH.x, z: HEARTH.z, radius: 0.3 },
} as const

/** 工地上只有两顶帐篷，家当与火塘在完工后一起落地。 */
export function pushResidenceShadow(positions: number[], finished = true): void {
  const discs: { x: number; z: number; radius: number }[] = [
    RESIDENCE_SHADOW.tent,
    RESIDENCE_SHADOW.smallTent,
  ]
  if (finished) {
    discs.push(
      RESIDENCE_SHADOW.lineFrom,
      RESIDENCE_SHADOW.lineTo,
      RESIDENCE_SHADOW.barrel,
      RESIDENCE_SHADOW.bench,
      RESIDENCE_SHADOW.hearth,
    )
  }
  pushSoftShadow(positions, discs)
}

/** 主格除两顶帐篷与木栏外的家当：晾衣绳、水桶、长凳、火塘 */
export function pushResidenceYard(positions: number[], colors: number[]): void {
  pushClothesline(positions, colors, LINE)
  pushWaterBarrel(positions, colors, BARREL)
  pushBench(positions, colors, BENCH)
  pushHearth(positions, colors, HEARTH)
}

/** 居住营地的主格家当：两顶帐篷、衣绳、水桶、长凳、火塘（两格升级的主格原样复用这套） */
export function pushResidence(
  positions: number[],
  colors: number[],
  tent: TentFabric = RESIDENCE_TENT,
  fenceTone: FenceTone = WOOD_FENCE,
): { readonly main: TentSway; readonly small: TentSway } {
  const main = pushTent(positions, colors, TENT, 'home', tent)
  const small = pushTent(positions, colors, SMALL_TENT, 'mini', tent)
  pushFence(positions, colors, FENCE, fenceTone)
  pushResidenceYard(positions, colors)
  return { main, small }
}

/** 两顶帐篷的门洞暖光 */
export function pushResidenceGlow(
  positions: number[],
  colors: number[],
  sway: { readonly main: TentSway; readonly small: TentSway },
): void {
  pushTentGlow(positions, colors, TENT, sway.main, { floorY: GLOW_Y })
  pushTentGlow(positions, colors, SMALL_TENT, sway.small, { floorY: GLOW_Y })
}

/** 建一座居住营地（建成态）：位置都以格心为原点 */
export function buildResidenceGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const sway = pushResidence(bodyPositions, bodyColors)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushResidenceGlow(glowPositions, glowColors, sway)

  // 火塘的火：白天也点着，火舌贴在柴堆上；夜里的光晕由展示格自己加
  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)
  const poolPositions: number[] = []
  const poolColors: number[] = []
  pushGlow(poolPositions, poolColors, HEARTH.x, HEARTH.z, 0.42, GLOW_Y)

  const shadowPositions: number[] = []
  pushResidenceShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'residence-body', [
        ...tentSwayRanges(sway.main, TENT),
        ...tentSwayRanges(sway.small, SMALL_TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'residence-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'residence-door-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'residence-flame'),
      flameAt: { x: HEARTH.x, y: PATCH_Y + 0.05, z: HEARTH.z },
      glow: buildingGeometryOf(poolPositions, poolColors, 'residence-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
