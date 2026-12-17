/**
 * 采矿场（建成态）：一顶 `work3` 档干活帐篷 —— 最宽的门洞，矿桶从这里进出；
 * 左前码着挖出来的铁矿石垛，右前立着木矿架（吊绳下挂着矿桶），一只藤筐在垛边
 * 装着矿石，一把鹤嘴锄斜靠在矿垛上。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算：帐篷半径 0.37、高 0.88；
 * 家当按四宫格视线沿轴摆，门前那条 45° 的路留空。
 *
 * 与其它建筑同一套做法：帐篷复用 `tentModel.ts`，木栏复用 `kit/fence.ts` 的围栏，
 * 明暗按三角形法线烘进顶点色，不依赖灯光；树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 *
 * 件都拆成一把把 push 函数（矿石、藤筐、木矿架、吊桶、鹤嘴锄、脚下土斑），
 * 建成态与施工骨架（`ironMineBuildModel.ts`）共用同一份画法，不另画一套。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushPebble, pushRingBand, pushSlab } from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import { IRON_COLORS } from '@src/game/models/nature/depositModel'
import {
  BASKET,
  CRUMBS,
  FENCE,
  GANTRY,
  IRON_MINE_TENT,
  ORE_LUMPS,
  PICK,
  TENT,
  TREES,
  type BasketSpot,
  type OreLumpSpot,
} from '@src/game/models/buildings/ironMineStyle'

const C = PALETTE

/** 矿垛脚下那片土与影子的落点：垛码在它上面 */
const PILE = { x: -0.34, z: 0.44 } as const

/** 一块挖出来的铁矿石：矿石同款圆团，灰 / 铜金属按档位交错 */
export function pushOreLump(positions: number[], colors: number[], spot: OreLumpSpot): void {
  pushPebble(
    positions,
    colors,
    spot.x,
    spot.z,
    spot.radius,
    spot.height,
    IRON_COLORS[spot.tone]!,
    BASE_Y + 0.002,
  )
}

/** 一只藤筐：矮筒筐身 + 口沿一道麻绳箍，筐里露两块矿石 */
export function pushOreBasket(positions: number[], colors: number[], spot: BasketSpot): void {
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
    IRON_COLORS[1]!,
    y + spot.height * 0.92,
  )
  pushPebble(
    positions,
    colors,
    spot.x + 0.03,
    spot.z - 0.018,
    spot.radius * 0.44,
    spot.height * 0.18,
    IRON_COLORS[0]!,
    y + spot.height * 0.92,
  )
}

/** 木矿架的梁腿：两根斜腿撑一根顶梁，中间一道横撑（吊绳与矿桶另由 `pushGantryHoist` 挂上） */
export function pushGantryFrame(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  const dx = (Math.cos(GANTRY.yaw) * GANTRY.width) / 2
  const dz = (Math.sin(GANTRY.yaw) * GANTRY.width) / 2
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      [GANTRY.x + dx * side, y, GANTRY.z + dz * side],
      [GANTRY.x + dx * side * 0.6, y + GANTRY.height, GANTRY.z + dz * side * 0.6],
      0.018,
      C.wood,
      6,
    )
  }
  pushBeam(
    positions,
    colors,
    [GANTRY.x - dx * 0.6, y + GANTRY.height, GANTRY.z - dz * 0.6],
    [GANTRY.x + dx * 0.6, y + GANTRY.height, GANTRY.z + dz * 0.6],
    0.015,
    C.woodDark,
    6,
  )
  pushBeam(
    positions,
    colors,
    [GANTRY.x - dx * 0.8, y + GANTRY.height * 0.45, GANTRY.z - dz * 0.8],
    [GANTRY.x + dx * 0.8, y + GANTRY.height * 0.45, GANTRY.z + dz * 0.8],
    0.011,
    C.wood,
    6,
  )
}

/** 吊绳与矿桶：绳头收在顶梁正中，桶口露一块矿石 */
export function pushGantryHoist(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003
  pushBeam(
    positions,
    colors,
    [GANTRY.x, y + GANTRY.height, GANTRY.z],
    [GANTRY.x, y + GANTRY.height * 0.55, GANTRY.z],
    0.005,
    C.rope,
    6,
  )
  pushSlab(
    positions,
    colors,
    [GANTRY.x, y + GANTRY.height * 0.46, GANTRY.z],
    [0.075, 0.08, 0.075],
    GANTRY.yaw,
    C.woodDark,
  )
  pushPebble(
    positions,
    colors,
    GANTRY.x,
    GANTRY.z,
    0.03,
    0.014,
    IRON_COLORS[1]!,
    y + GANTRY.height * 0.46 + 0.04,
  )
}

/** 鹤嘴锄：木柄斜靠在矿垛上，石镐头横插进矿石缝里 */
export function pushPick(positions: number[], colors: number[]): void {
  const [fx, fz] = PICK.from
  const [tx, tz] = PICK.to
  pushBeam(
    positions,
    colors,
    [fx, BASE_Y + PICK.topY, fz],
    [tx, BASE_Y + PICK.bottomY + 0.06, tz],
    0.011,
    C.wood,
    6,
  )
  pushSlab(
    positions,
    colors,
    [tx, BASE_Y + PICK.bottomY, tz],
    [0.09, 0.026, 0.024],
    Math.atan2(tz - fz, tx - fx) + Math.PI / 2,
    C.stoneDark,
  )
}

/** 家当脚下各垫一片踩实的土 */
export const GROUND_PATCHES = [
  { x: PILE.x, z: PILE.z, radius: 0.3, sides: 12, seed: 3, color: C.dirt },
  { x: GANTRY.x, z: GANTRY.z, radius: 0.24, sides: 10, seed: 5, color: C.dirt },
  { x: BASKET.x, z: BASKET.z, radius: 0.16, sides: 10, seed: 7, color: C.dirt },
] as const

/** 一片踩实的土：`index` 按 `GROUND_PATCHES` 表 —— 施工动画一片片铺时用 */
export function pushIronMineGroundPatch(positions: number[], colors: number[], index: number): void {
  const patch = GROUND_PATCHES[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, patch.sides, PATCH_Y, patch.color, 1, patch.seed)
}

/** 帐篷、矿垛、木矿架、藤筐各自的软阴影落点（树影由树那套自己画） */
export const IRON_MINE_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  pile: { x: PILE.x, z: PILE.z, radius: 0.42 },
  gantry: { x: GANTRY.x, z: GANTRY.z, radius: 0.38 },
  basket: { x: BASKET.x, z: BASKET.z, radius: 0.2 },
} as const

export function pushIronMineShadow(positions: number[], finished = true): void {
  pushSoftShadow(positions, [
    IRON_MINE_SHADOW.tent,
    IRON_MINE_SHADOW.pile,
    ...(finished ? [IRON_MINE_SHADOW.gantry, IRON_MINE_SHADOW.basket] : []),
  ])
}

/** 建一座采矿场（建成态）：位置都以格心为原点 */
export function buildIronMineGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work3', IRON_MINE_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  for (let index = 0; index < GROUND_PATCHES.length; index++) {
    pushIronMineGroundPatch(bodyPositions, bodyColors, index)
  }
  for (const lump of ORE_LUMPS) pushOreLump(bodyPositions, bodyColors, lump)
  for (const crumb of CRUMBS) pushOreLump(bodyPositions, bodyColors, crumb)
  pushPick(bodyPositions, bodyColors)
  pushGantryFrame(bodyPositions, bodyColors)
  pushGantryHoist(bodyPositions, bodyColors)
  pushOreBasket(bodyPositions, bodyColors, BASKET)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushIronMineShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'iron-mine-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'iron-mine-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'iron-mine-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
