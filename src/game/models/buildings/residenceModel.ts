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
import { TAU, polarPoint, wobble } from '@src/game/models/kit/geometry'
import { pushFence, type FenceTone, WOOD_FENCE } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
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

/** 一块布的颜色：奶白 / 米白 / 赤陶，正好用上配色里那点赤陶 */
const CLOTH_TONES = [C.canvas, C.trim, C.band] as const

/** 晾衣绳：两根 T 形柱、一根微微下垂的绳，三块布挂在绳上 */
function pushClothesline(
  positions: number[],
  colors: number[],
  line: {
    readonly from: { readonly x: number; readonly z: number }
    readonly to: { readonly x: number; readonly z: number }
    readonly height: number
    readonly cloths: readonly { readonly t: number; readonly tone: number }[]
  },
): void {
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

  // 绳：中点下垂一点，两段折线
  const mid: Vec3 = [from[0] + dx * 0.5, top - 0.035, from[2] + dz * 0.5]
  pushBeam(positions, colors, [from[0], top, from[2]], mid, 0.005, C.rope, 4)
  pushBeam(positions, colors, mid, [to[0], top, to[2]], 0.005, C.rope, 4)

  // 三块布：顺着绳挂下来，布宽顺着绳的方向 —— 布面与绳同一个立面
  const yaw = Math.atan2(dz, dx)
  for (const cloth of line.cloths) {
    const sag = Math.sin(Math.PI * cloth.t) * 0.035
    const x = from[0] + dx * cloth.t
    const z = from[2] + dz * cloth.t
    pushSlab(
      positions,
      colors,
      [x, top - sag - 0.065, z],
      [0.11, 0.16, 0.006],
      yaw,
      CLOTH_TONES[cloth.tone]!,
    )
  }
}

/** 水桶：木桶里盛着水，桶腰两道箍、桶口一圈水面 */
function pushWaterBarrel(positions: number[], colors: number[], spot: typeof BARREL): void {
  pushBarrel(positions, colors, { ...spot, top: 'water' })
}

/** 长凳：一张矮凳，座板下两条腿，背后一道横档 */
function pushBench(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number; readonly width: number },
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const half = spot.width / 2
  pushSlab(positions, colors, [spot.x, BASE_Y + 0.075, spot.z], [spot.width, 0.02, 0.1], spot.yaw, C.wood)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * (half - 0.02), 0)
    pushBeam(positions, colors, [x, BASE_Y, z], [x, BASE_Y + 0.075, z], 0.012, C.wood, 5, C.endGrain)
  }
  // 背后的横档：凳子有靠背，读得出是给人坐的
  const [leftX, leftZ] = at(-half * 0.8, 0.045)
  const [rightX, rightZ] = at(half * 0.8, 0.045)
  pushBeam(positions, colors, [leftX, BASE_Y + 0.16, leftZ], [rightX, BASE_Y + 0.16, rightZ], 0.009, C.woodLight, 5)
  for (const side of [-1, 1]) {
    const [x, z] = at(side * (half - 0.02), 0.045)
    pushBeam(positions, colors, [x, BASE_Y + 0.075, z], [x, BASE_Y + 0.16, z], 0.009, C.woodLight, 5)
  }
}

/** 火塘：一圈泥地、八块围石、三根搭成小堆的柴 —— 住家的灶，不点也认得出 */
function pushHearth(positions: number[], colors: number[], spot: typeof HEARTH): void {
  pushDisc(positions, colors, spot.x, spot.z, spot.radius + 0.06, 12, PATCH_Y, C.dirt, 1, 2)
  for (let index = 0; index < 4; index++) {
    const angle = (index / 4) * TAU + 0.2
    const size = 0.034 + wobble(index, 17) * 0.012
    const [x, , z] = polarPoint(spot.x, spot.z, spot.radius, angle, 0)
    pushPebble(positions, colors, x, z, size, size * 0.9, index % 3 === 0 ? C.stoneDark : C.stone, PATCH_Y + 0.002)
  }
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

/** 两顶帐篷、晾衣绳、水桶、长凳各自的软阴影 */
export function pushResidenceShadow(positions: number[], line = true, barrel = true, bench = true): void {
  const discs = [
    { x: TENT.x, z: TENT.z, radius: 1 },
    { x: SMALL_TENT.x, z: SMALL_TENT.z, radius: 0.42 },
  ]
  if (line) discs.push({ x: (LINE.from.x + LINE.to.x) / 2, z: (LINE.from.z + LINE.to.z) / 2, radius: 0.34 })
  if (barrel) discs.push({ x: BARREL.x, z: BARREL.z, radius: 0.26 })
  if (bench) discs.push({ x: BENCH.x, z: BENCH.z, radius: 0.24 })
  discs.push({ x: HEARTH.x, z: HEARTH.z, radius: 0.3 })
  pushSoftShadow(positions, discs)
}

/** 居住营地的主格家当：两顶帐篷、晾衣绳、水桶、长凳、火塘（两格升级的主格原样复用这套） */
export function pushResidence(
  positions: number[],
  colors: number[],
  tent: TentFabric = RESIDENCE_TENT,
  fenceTone: FenceTone = WOOD_FENCE,
): { readonly main: TentSway; readonly small: TentSway } {
  const main = pushTent(positions, colors, TENT, 'home', tent)
  const small = pushTent(positions, colors, SMALL_TENT, 'mini', tent)
  pushFence(positions, colors, FENCE, fenceTone)
  pushClothesline(positions, colors, LINE)
  pushWaterBarrel(positions, colors, BARREL)
  pushBench(positions, colors, BENCH)
  pushHearth(positions, colors, HEARTH)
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
