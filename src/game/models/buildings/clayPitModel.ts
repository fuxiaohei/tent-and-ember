/**
 * 采土场（建成态）：一顶 `work3` 档干活帐篷 —— 最宽的门洞，土筐从这里进出；
 * 左前码着挖出来的黏土垛，右前立着晒泥架（架上摊着泥板），两只藤筐一只在垛边、
 * 一只在架下，一把铲斜靠在土垛上。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算：帐篷半径 0.37、高 0.88；
 * 家当按四宫格视线沿轴摆，门前那条 45° 的路留空。
 *
 * 与其它建筑同一套做法：帐篷复用 `tentModel.ts`，木栏复用 `kit/fence.ts` 的围栏，
 * 明暗按三角形法线烘进顶点色，不依赖灯光；树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 *
 * 件都拆成一把把 push 函数（土坷垃、藤筐、晒泥架、泥板、铲、脚下土斑），
 * 建成态与施工骨架（`clayPitBuildModel.ts`）共用同一份画法，不另画一套。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushPebble, pushRingBand, pushSlab } from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { CLAY_COLORS, CLAY_WET } from '@src/game/models/nature/depositModel'
import {
  BASKETS,
  CLAY_LUMPS,
  CLAY_PIT_TENT,
  CRUMBS,
  FENCE,
  RACK,
  SHOVEL,
  SLABS,
  TENT,
  TREES,
  type BasketSpot,
  type ClayLumpSpot,
  type SlabSpot,
} from '@src/game/models/buildings/clayPitStyle'

const C = PALETTE

/** 土垛脚下那片湿泥与影子的落点：垛码在它上面 */
const PILE = { x: -0.34, z: 0.44 } as const

/** 一块挖出来的黏土坷垃：土丘同款圆团，深浅按档位错开 */
export function pushClayLump(positions: number[], colors: number[], spot: ClayLumpSpot): void {
  pushPebble(
    positions,
    colors,
    spot.x,
    spot.z,
    spot.radius,
    spot.height,
    CLAY_COLORS[spot.tone]!,
    BASE_Y + 0.002,
  )
}

/** 一只藤筐：矮筒筐身 + 口沿一道麻绳箍，筐里露两块土坷垃 */
export function pushBasket(positions: number[], colors: number[], spot: BasketSpot): void {
  const y = BASE_Y + 0.003
  pushBeam(
    positions,
    colors,
    [spot.x, y, spot.z],
    [spot.x, y + spot.height, spot.z],
    spot.radius,
    C.endGrain,
    8,
    C.woodLight,
  )
  pushRingBand(
    positions,
    colors,
    spot.x,
    spot.z,
    spot.radius * 0.92,
    spot.radius * 1.08,
    y + spot.height * 0.86,
    8,
    C.rope,
  )
  pushPebble(
    positions,
    colors,
    spot.x - 0.022,
    spot.z + 0.012,
    spot.radius * 0.52,
    spot.height * 0.22,
    CLAY_COLORS[2]!,
    y + spot.height * 0.92,
  )
  pushPebble(
    positions,
    colors,
    spot.x + 0.03,
    spot.z - 0.018,
    spot.radius * 0.44,
    spot.height * 0.18,
    CLAY_COLORS[0]!,
    y + spot.height * 0.92,
  )
}

/** 晒泥架的立柱与横杆：两根立柱撑着上下两根横杆（泥板另由 `pushRackSlab` 摊上去） */
export function pushRackFrame(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const dx = (Math.cos(RACK.yaw) * RACK.width) / 2
  const dz = (Math.sin(RACK.yaw) * RACK.width) / 2
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      [RACK.x + dx * side, y, RACK.z + dz * side],
      [RACK.x + dx * side, y + RACK.height, RACK.z + dz * side],
      0.016,
      C.wood,
      6,
    )
  }
  for (const tier of [1, 0.55]) {
    pushBeam(
      positions,
      colors,
      [RACK.x - dx, y + RACK.height * tier, RACK.z - dz],
      [RACK.x + dx, y + RACK.height * tier, RACK.z + dz],
      0.013,
      C.woodDark,
      6,
    )
  }
}

/** 架上的一块泥板：摊在上杆或下杆上晾（`slab.tier` 定哪根杆），晾干的浅土色 */
export function pushRackSlab(positions: number[], colors: number[], slab: SlabSpot): void {
  const y = BASE_Y + 0.003
  // 上杆摊得高一点、下杆矮一点
  const tierY = slab.tier === 1 ? RACK.height : RACK.height * 0.55
  pushSlab(
    positions,
    colors,
    [slab.x, y + tierY + 0.012 + slab.h / 2, slab.z],
    [slab.w, slab.h, slab.d],
    slab.yaw,
    CLAY_COLORS[3]!,
  )
}

/** 铲：木柄斜靠在土垛上，宽石铲头插进坷垃缝里 */
export function pushShovel(positions: number[], colors: number[]): void {
  const [fx, fz] = SHOVEL.from
  const [tx, tz] = SHOVEL.to
  pushBeam(
    positions,
    colors,
    [fx, BASE_Y + SHOVEL.topY, fz],
    [tx, BASE_Y + SHOVEL.bottomY + 0.06, tz],
    0.011,
    C.wood,
    6,
  )
  pushSlab(
    positions,
    colors,
    [tx, BASE_Y + SHOVEL.bottomY, tz],
    [0.062, 0.08, 0.014],
    Math.atan2(tz - fz, tx - fx),
    C.stoneDark,
  )
}

/** 家当脚下各垫一片踩实的土：土垛下是湿泥，其余是干土 */
export const GROUND_PATCHES = [
  { x: PILE.x, z: PILE.z, radius: 0.3, sides: 12, seed: 3, color: CLAY_WET },
  { x: RACK.x, z: RACK.z, radius: 0.26, sides: 10, seed: 5, color: C.dirt },
  { x: BASKETS[0]!.x, z: BASKETS[0]!.z, radius: 0.16, sides: 10, seed: 7, color: C.dirt },
  { x: BASKETS[1]!.x, z: BASKETS[1]!.z, radius: 0.16, sides: 10, seed: 9, color: C.dirt },
] as const

/** 一片踩实的土：`index` 按 `GROUND_PATCHES` 表 —— 施工动画一片片铺时用 */
export function pushClayPitGroundPatch(positions: number[], colors: number[], index: number): void {
  const patch = GROUND_PATCHES[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, patch.sides, PATCH_Y, patch.color, 1, patch.seed)
}

/** 帐篷、土垛、晒泥架、藤筐各自的软阴影落点（树影由树那套自己画） */
export const CLAY_PIT_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  pile: { x: PILE.x, z: PILE.z, radius: 0.42 },
  rack: { x: RACK.x, z: RACK.z, radius: 0.4 },
  /** 两只藤筐各一片，与 `BASKETS` 一一对应 */
  baskets: [
    { x: BASKETS[0]!.x, z: BASKETS[0]!.z, radius: 0.2 },
    { x: BASKETS[1]!.x, z: BASKETS[1]!.z, radius: 0.2 },
  ],
} as const

export function pushClayPitShadow(positions: number[], finished = true): void {
  pushSoftShadow(positions, [
    CLAY_PIT_SHADOW.tent,
    CLAY_PIT_SHADOW.pile,
    ...(finished ? [CLAY_PIT_SHADOW.rack, ...CLAY_PIT_SHADOW.baskets] : []),
  ])
}

/** 建一座采土场（建成态）：位置都以格心为原点 */
export function buildClayPitGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work3', CLAY_PIT_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  for (let index = 0; index < GROUND_PATCHES.length; index++) {
    pushClayPitGroundPatch(bodyPositions, bodyColors, index)
  }
  for (const lump of CLAY_LUMPS) pushClayLump(bodyPositions, bodyColors, lump)
  for (const crumb of CRUMBS) pushClayLump(bodyPositions, bodyColors, crumb)
  pushShovel(bodyPositions, bodyColors)
  pushRackFrame(bodyPositions, bodyColors)
  for (const slab of SLABS) pushRackSlab(bodyPositions, bodyColors, slab)
  for (const basket of BASKETS) pushBasket(bodyPositions, bodyColors, basket)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushClayPitShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'clay-pit-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'clay-pit-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'clay-pit-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
