/**
 * 石院居所的构件画法：主格原样是居住营地（`pushResidence` 借来，只把围栏换成石矮栏），
 * 附属格是住人的院子 —— 一中一小两顶帐篷（偏石灰的麻布）、菜圃、晾衣绳、长凳、水桶、坐木。
 * 「石」落在围栏上：主格与院子的围栏都走大帐建镇那套石矮栏（`greatCampStyle.STONE_FENCE`）。
 *
 * 建造中（`buildStoneResidenceSiteGeometry`，在 `stoneResidenceSiteModel.ts`）：
 * 中帐蒙了半幅帆布、小帐只立骨架，菜圃翻了土还没种，晾衣绳与长凳没搬来。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushDisc,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import {
  pushCanvasRoll,
  pushTent,
  pushTentCanvas,
  pushTentFrame,
  pushTentGlow,
  tentSwayRanges,
  type TentSway,
} from '@src/game/models/parts/tentModel'
import { flameGeometryOf, pushFlame, pushGlow } from '@src/game/models/parts/fire'
import { YARD_FENCE } from '@src/game/models/buildings/timberCampStyle'
import { STONE_FENCE } from '@src/game/models/buildings/greatCampStyle'
import {
  pushResidence,
  pushResidenceGlow,
  pushResidenceShadow,
} from '@src/game/models/buildings/residenceModel'
import {
  HEARTH,
  RESIDENCE_TENT,
  SMALL_TENT as MAIN_SMALL_TENT,
  TENT,
  TREES,
} from '@src/game/models/buildings/residenceStyle'
import { pushStump } from '@src/game/models/buildings/greatCampModel'
import {
  ANNEX_BENCH,
  ANNEX_JAR,
  ANNEX_RACK,
  ANNEX_TREES,
  MID_TENT,
  PLOT,
  SMALL_TENT,
  STONE_RESIDENCE_TENT,
  STUMP,
  YARD_GROUND,
} from './stoneResidenceStyle'

const C = PALETTE

/** 陶水缸：大肚收口 —— 缸身三段（收底、鼓肚、收口）+ 麻绳箍 + 满满一缸水 */
export function pushWaterJar(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly radius: number; readonly height: number },
): void {
  const y = BASE_Y + 0.003
  const r = spot.radius
  const h = spot.height
  pushBeam(positions, colors, [spot.x, y, spot.z], [spot.x, y + h * 0.3, spot.z], r * 0.72, C.stoneCut, 8, C.stone)
  pushBeam(positions, colors, [spot.x, y + h * 0.3, spot.z], [spot.x, y + h * 0.78, spot.z], r, C.stoneCut, 8, C.stone)
  pushBeam(positions, colors, [spot.x, y + h * 0.78, spot.z], [spot.x, y + h, spot.z], r * 0.66, C.stoneCut, 8, C.stone)
  pushRingBand(positions, colors, spot.x, spot.z, r * 0.6, r * 0.78, y + h * 0.94, 8, C.rope)
  // 水面贴着口沿（盖在缸口顶盖之上才看得见水）
  pushDisc(positions, colors, spot.x, spot.z, r * 0.6, 8, y + h + 0.002, C.water)
}

/** 折角石凳：两段石面拼个直角，石腿垫底 —— 石栏一脉的坐具，不是主格的木长凳 */
export function pushCornerBench(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number },
): void {
  const y = BASE_Y + 0.003
  const at = localFrame(spot.x, spot.z, spot.yaw)
  pushSlab(positions, colors, [spot.x, y + 0.104, spot.z], [0.29, 0.028, 0.105], spot.yaw, C.stoneCut)
  const [bx, bz] = at(0.092, 0.108)
  pushSlab(positions, colors, [bx, y + 0.104, bz], [0.104, 0.028, 0.208], spot.yaw, C.stoneCut)
  const legs = [
    [-0.104, 0],
    [0.104, 0],
    [0.092, 0.176],
  ] as const
  for (const [lx, lz] of legs) {
    const [x, z] = at(lx, lz)
    pushSlab(positions, colors, [x, y + 0.044, z], [0.044, 0.088, 0.044], spot.yaw, C.stone)
  }
}

/**
 * 晾架：两副 X 撑挑一根晾杆，两件布搭在杆上（杆两侧各垂一片，读成一整件）——
 * 跟主格的 T 柱晾衣绳不是一样活。
 */
export function pushDryingRack(
  positions: number[],
  colors: number[],
  spot: { readonly x: number; readonly z: number; readonly yaw: number; readonly width: number },
): void {
  const y = BASE_Y + 0.003
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const top = y + 0.336
  for (const side of [-1, 1]) {
    const [fx, fz] = at(side * spot.width * 0.5, 0)
    pushBeam(positions, colors, [fx, y, fz - 0.088], [fx, top, fz + 0.016], 0.0112, C.wood, 6, C.endGrain)
    pushBeam(positions, colors, [fx, y, fz + 0.088], [fx, top, fz - 0.016], 0.0112, C.wood, 6, C.endGrain)
  }
  const [l0x, l0z] = at(-spot.width * 0.5 - 0.04, 0)
  const [l1x, l1z] = at(spot.width * 0.5 + 0.04, 0)
  pushBeam(positions, colors, [l0x, top, l0z], [l1x, top, l1z], 0.0136, C.wood, 6, C.endGrain)
  const perpX = -Math.sin(spot.yaw)
  const perpZ = Math.cos(spot.yaw)
  for (const [dx, tone] of [
    [-0.128, C.canvas],
    [0.112, C.band],
  ] as const) {
    const [cx, cz] = at(dx, 0)
    for (const side of [-1, 1]) {
      pushSlab(
        positions,
        colors,
        [cx + perpX * side * 0.0112, top - 0.08, cz + perpZ * side * 0.0112],
        [0.104, 0.152, 0.005],
        spot.yaw,
        tone,
      )
    }
  }
}

/** 菜圃的木框：四块矮板围一畦 */
export function pushPlotFrame(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(PLOT.x, PLOT.z, PLOT.yaw)
  for (const side of [-1, 1]) {
    const [lx, lz] = at(0, side * PLOT.d * 0.5)
    pushSlab(positions, colors, [lx, y + 0.03, lz], [PLOT.w, 0.06, 0.035], PLOT.yaw, C.woodDark)
  }
  for (const side of [-1, 1]) {
    const [lx, lz] = at(side * PLOT.w * 0.5, 0)
    pushSlab(positions, colors, [lx, y + 0.03, lz], [0.035, 0.06, PLOT.d], PLOT.yaw, C.woodDark)
  }
}

/** 菜圃里翻过的土 */
export function pushPlotSoil(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  pushDisc(positions, colors, PLOT.x, PLOT.z, PLOT.w * 0.46, 10, y + 0.045, C.soilDark, 1, 5)
}

/** 菜圃里两行八棵菜 */
export function pushPlotCrops(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const at = localFrame(PLOT.x, PLOT.z, PLOT.yaw)
  for (let row = 0; row < 2; row++) {
    for (let index = 0; index < 4; index++) {
      const [cx, cz] = at(-PLOT.w * 0.32 + index * PLOT.w * 0.21, (row - 0.5) * PLOT.d * 0.42)
      pushCone(
        positions,
        colors,
        cx,
        cz,
        0.026,
        y + 0.045,
        0.055 + (index % 2) * 0.015,
        5,
        row === 0 ? C.crop : C.cropDark,
      )
    }
  }
}

/** 菜圃：矮木框里一畦翻过的土，两行菜 */
function pushPlot(positions: number[], colors: number[]): void {
  pushPlotFrame(positions, colors)
  pushPlotSoil(positions, colors)
  pushPlotCrops(positions, colors)
}

/** 院子的软阴影：两顶帐篷、菜圃、晾架、石凳、水缸各一块（树影与主格的影子由各自那套画） */
export const STONE_RESIDENCE_SHADOW = {
  mid: { x: MID_TENT.x, z: MID_TENT.z, radius: 0.56 },
  small: { x: SMALL_TENT.x, z: SMALL_TENT.z, radius: 0.36 },
  plot: { x: PLOT.x, z: PLOT.z, radius: 0.26 },
  rack: { x: ANNEX_RACK.x, z: ANNEX_RACK.z, radius: 0.21 },
  bench: { x: ANNEX_BENCH.x, z: ANNEX_BENCH.z, radius: 0.18 },
  jar: { x: ANNEX_JAR.x, z: ANNEX_JAR.z, radius: 0.15 },
} as const

export function pushStoneResidenceShadow(
  positions: number[],
  options: { readonly yard?: boolean } = {},
): void {
  const { yard = true } = options
  pushSoftShadow(positions, [
    STONE_RESIDENCE_SHADOW.mid,
    STONE_RESIDENCE_SHADOW.small,
    ...(yard
      ? [
          STONE_RESIDENCE_SHADOW.plot,
          STONE_RESIDENCE_SHADOW.rack,
          STONE_RESIDENCE_SHADOW.bench,
          STONE_RESIDENCE_SHADOW.jar,
        ]
      : []),
  ])
}

/** 院里的泥地斑：`index` 按 `YARD_GROUND` 表 */
export function pushStoneResidenceGroundPatch(
  positions: number[],
  colors: number[],
  index: number,
): void {
  const patch = YARD_GROUND[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, 10, PATCH_Y, C.dirt, patch.bias, patch.seed)
}

/** 院子那格的家当：石栏、地、两顶帐篷、菜圃、晾衣绳、长凳、水桶、坐木 */
function pushStoneResidenceYard(
  positions: number[],
  colors: number[],
): { readonly mid: TentSway; readonly small: TentSway } {
  pushFenceLine(positions, colors, YARD_FENCE, Number.POSITIVE_INFINITY, STONE_FENCE)
  for (let index = 0; index < YARD_GROUND.length; index++) {
    pushStoneResidenceGroundPatch(positions, colors, index)
  }
  const mid = pushTent(positions, colors, MID_TENT, 'mini', STONE_RESIDENCE_TENT)
  const small = pushTent(positions, colors, SMALL_TENT, 'mini', STONE_RESIDENCE_TENT)
  pushPlot(positions, colors)
  pushDryingRack(positions, colors, ANNEX_RACK)
  pushCornerBench(positions, colors, ANNEX_BENCH)
  pushWaterJar(positions, colors, ANNEX_JAR)
  pushStump(positions, colors, STUMP)
  return { mid, small }
}

/**
 * 院子那格的早期版本：石栏插了五根桩；中帐立起骨架、帆布蒙了一半、卷布搁在脚边，
 * 小帐只立骨架还没蒙布；菜圃翻了土还没种，晾架、石凳、水缸都还没搬来。
 */
export function pushStoneResidenceYardSite(positions: number[], colors: number[]): void {
  pushFenceLine(positions, colors, YARD_FENCE, 5, STONE_FENCE)
  for (const patch of YARD_GROUND) {
    pushDisc(positions, colors, patch.x, patch.z, patch.radius, 10, PATCH_Y, C.dirt, patch.bias, patch.seed)
  }
  pushTentFrame(positions, colors, MID_TENT)
  pushTentCanvas(positions, colors, MID_TENT, STONE_RESIDENCE_TENT)
  pushCanvasRoll(positions, colors, MID_TENT, 0.35, STONE_RESIDENCE_TENT)
  pushTentFrame(positions, colors, SMALL_TENT)
  const plotY = BASE_Y + 0.003
  const at = localFrame(PLOT.x, PLOT.z, PLOT.yaw)
  for (const side of [-1, 1]) {
    const [lx, lz] = at(0, side * PLOT.d * 0.5)
    pushSlab(positions, colors, [lx, plotY + 0.03, lz], [PLOT.w, 0.06, 0.035], PLOT.yaw, C.woodDark)
  }
  pushDisc(positions, colors, PLOT.x, PLOT.z, PLOT.w * 0.46, 10, plotY + 0.045, C.soilDark, 1, 5)
}

/** 建一座石院居所（建成态）：主格那一格原样是居住营地，位置都以主格格心为原点 */
export function buildStoneResidenceGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const sway = pushResidence(bodyPositions, bodyColors, RESIDENCE_TENT, STONE_FENCE)
  const yardSway = pushStoneResidenceYard(bodyPositions, bodyColors)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushResidenceGlow(glowPositions, glowColors, sway)
  pushTentGlow(glowPositions, glowColors, MID_TENT, yardSway.mid, { floorY: GLOW_Y })
  pushTentGlow(glowPositions, glowColors, SMALL_TENT, yardSway.small, { floorY: GLOW_Y })

  // 火塘的火：与居住营地同一个火塘、同一处光晕
  const flamePositions: number[] = []
  const flameHeights: number[] = []
  const flameCores: number[] = []
  pushFlame(flamePositions, flameHeights, flameCores)
  const poolPositions: number[] = []
  const poolColors: number[] = []
  pushGlow(poolPositions, poolColors, HEARTH.x, HEARTH.z, 0.42, GLOW_Y)

  const shadowPositions: number[] = []
  pushResidenceShadow(shadowPositions)
  pushStoneResidenceShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'stone-residence-body', [
        ...tentSwayRanges(sway.main, TENT),
        ...tentSwayRanges(sway.small, MAIN_SMALL_TENT),
        ...tentSwayRanges(yardSway.mid, MID_TENT),
        ...tentSwayRanges(yardSway.small, SMALL_TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'stone-residence-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'stone-residence-door-glow'),
      flame: flameGeometryOf(flamePositions, flameHeights, flameCores, 'stone-residence-flame'),
      flameAt: { x: HEARTH.x, y: PATCH_Y + 0.05, z: HEARTH.z },
      glow: buildingGeometryOf(poolPositions, poolColors, 'stone-residence-glow'),
    },
    flags: [],
    trees: [...TREES, ...ANNEX_TREES],
  }
}
