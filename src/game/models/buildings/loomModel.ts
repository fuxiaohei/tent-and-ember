/**
 * 织坊（建成态）：一顶亚麻色干活棚，右前立着大木织机（经线绷着、幅布垂下来），
 * 左前案台叠着成匹的布，正前一只线筐，左后栏边拉一根晒布绳挂着三幅布。
 *
 * 比例按一格地（HEX_SIZE = 1）算：棚半径 0.3、高 0.74；织机高 0.58，是场里最高的家当；
 * 案台 0.22 高；晒布绳柱 0.42 高。明暗按三角形法线烘进顶点色；
 * 棚复用 `tentModel.ts`，栏复用 `kit/fence.ts`，树走 `treeModel.ts`。
 * 件都拆成 push 函数，建成态与施工骨架共用同一份画法。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { quadSide } from '@src/game/models/kit/light'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  CLOTH_BOLTS,
  CLOTH_COLORS,
  CLOTH_DARKS,
  CLOTH_LINE,
  FENCE,
  LOOM,
  LOOM_PATCHES,
  LOOM_TENT,
  TABLE,
  TENT,
  TREES,
  YARN_BASKET,
} from '@src/game/models/buildings/loomStyle'

const C = PALETTE

/** 帆布卷搁在棚脚边的角度（弧度）：工地态与施工骨架共用 */
export const LOOM_ROLL_ANGLE = 0.35

/** 一片踩实的土：`index` 按 `LOOM_PATCHES` 表 —— 施工动画一片片踩出时用 */
export function pushLoomPatch(positions: number[], colors: number[], index: number): void {
  const patch = LOOM_PATCHES[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, patch.sides, PATCH_Y, C.dirt, 1, patch.seed)
}

/** 织机的木架：两根立柱、顶梁、卷布轴、底撑与两条脚 */
export function pushLoomFrame(positions: number[], colors: number[]): void {
  const at = localFrame(LOOM.x, LOOM.z, LOOM.yaw)
  const half = LOOM.width / 2
  const top = BASE_Y + LOOM.height
  const postRadius = 0.018
  for (const side of [-1, 1]) {
    const [px, pz] = at(side * half, 0)
    pushBeam(positions, colors, [px, BASE_Y, pz], [px, top, pz], postRadius, C.wood, 6, C.endGrain)
    // 脚：立柱落地处的短横撑
    const [f0x, f0z] = at(side * half, -0.07)
    const [f1x, f1z] = at(side * half, 0.07)
    pushBeam(positions, colors, [f0x, BASE_Y + 0.02, f0z], [f1x, BASE_Y + 0.02, f1z], 0.015, C.woodDark, 5, C.endGrain)
    // 侧撑：从脚后斜到柱腰
    const [bx, bz] = at(side * half, -0.07)
    const [mx, mz] = at(side * half, -0.012)
    pushBeam(positions, colors, [bx, BASE_Y + 0.02, bz], [mx, BASE_Y + LOOM.height * 0.55, mz], 0.011, C.woodDark, 5)
  }
  const [tx0, tz0] = at(-half, 0)
  const [tx1, tz1] = at(half, 0)
  pushBeam(positions, colors, [tx0, top, tz0], [tx1, top, tz1], 0.019, C.woodLight, 6, C.endGrain)
  // 卷布轴与底梁
  for (const y of [0.09, 0.18]) {
    pushBeam(positions, colors, [tx0, BASE_Y + y, tz0], [tx1, BASE_Y + y, tz1], 0.016, C.woodDark, 6, C.endGrain)
  }
  // 顶梁下的经线短横杆，让经线有地方起头
  const [h0x, h0z] = at(-half * 0.86, 0)
  const [h1x, h1z] = at(half * 0.86, 0)
  pushBeam(positions, colors, [h0x, top - 0.04, h0z], [h1x, top - 0.04, h1z], 0.009, C.woodDark, 5)
}

/** 织机上的经线与垂下的幅布：三幅不同色的布并排挂在架上 */
export function pushLoomWeave(positions: number[], colors: number[]): void {
  const at = localFrame(LOOM.x, LOOM.z, LOOM.yaw)
  const half = LOOM.width / 2 - 0.035
  const top = BASE_Y + LOOM.height - 0.055
  const bottom = BASE_Y + 0.19
  const hint: Vec3 = [-Math.sin(LOOM.yaw), 0, Math.cos(LOOM.yaw)]
  const z = 0.014
  // 经线：从顶梁垂到卷布轴的一排细线
  for (let index = 0; index < 7; index++) {
    const lx = -half + (index / 6) * half * 2
    const [x, zz] = at(lx, z)
    pushBeam(positions, colors, [x, top, zz], [x, bottom, zz], 0.005, CLOTH_COLORS[2], 4)
  }
  // 幅布：三幅并排垂下，底边到卷布轴上方一点
  const piece = (half * 2) / 3
  for (let pieceIndex = 0; pieceIndex < 3; pieceIndex++) {
    const x0 = -half + pieceIndex * piece
    const x1 = x0 + piece
    const [ax, az] = at(x0, z + 0.006)
    const [bx, bz] = at(x1, z + 0.006)
    const yTop = top - 0.02
    const yBottom = bottom + 0.11
    const yHem = yBottom + 0.032
    const color = CLOTH_COLORS[pieceIndex]!
    const dark = CLOTH_DARKS[pieceIndex]!
    quadSide(
      positions,
      colors,
      [ax, yHem, az],
      [bx, yHem, bz],
      [bx, yTop, bz],
      [ax, yTop, az],
      color,
      1,
      hint,
    )
    // 下摆压一道深色织边
    quadSide(
      positions,
      colors,
      [ax, yBottom, az],
      [bx, yBottom, bz],
      [bx, yHem, bz],
      [ax, yHem, az],
      dark,
      1,
      hint,
    )
  }
  // 梭子搁在卷布轴上
  const [sx, sz] = at(0.06, 0.03)
  pushSlab(positions, colors, [sx, bottom + 0.03, sz], [0.09, 0.024, 0.03], LOOM.yaw, C.woodLight)
}

/** 裁布案台的腿与横撑 */
export function pushClothTableFrame(positions: number[], colors: number[]): void {
  const at = localFrame(TABLE.x, TABLE.z, TABLE.yaw)
  for (const [lx, lz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const [x, z] = at(lx * (TABLE.width / 2 - 0.025), lz * (TABLE.depth / 2 - 0.022))
    pushBeam(positions, colors, [x, BASE_Y, z], [x, BASE_Y + TABLE.height, z], 0.014, C.wood, 5, C.endGrain)
  }
  const [ax, az] = at(-TABLE.width / 2 + 0.025, 0)
  const [bx, bz] = at(TABLE.width / 2 - 0.025, 0)
  pushBeam(positions, colors, [ax, BASE_Y + TABLE.height * 0.4, az], [bx, BASE_Y + TABLE.height * 0.4, bz], 0.011, C.woodDark, 5)
}

/** 裁布案台面 */
export function pushClothTableTop(positions: number[], colors: number[]): void {
  pushSlab(
    positions,
    colors,
    [TABLE.x, BASE_Y + TABLE.height + 0.012, TABLE.z],
    [TABLE.width, 0.024, TABLE.depth],
    TABLE.yaw,
    C.woodLight,
  )
}

/** 案台上的一摞布：`index` 按 `CLOTH_BOLTS` 表，每摞一到两层 */
export function pushClothBolt(positions: number[], colors: number[], index: number): void {
  const bolt = CLOTH_BOLTS[index]
  if (bolt === undefined) return
  const at = localFrame(TABLE.x, TABLE.z, TABLE.yaw)
  const [x, z] = at(bolt.along, bolt.across)
  const baseY = BASE_Y + TABLE.height + 0.024
  const color = CLOTH_COLORS[bolt.color]!
  const dark = CLOTH_DARKS[bolt.color]!
  for (let layer = 0; layer < bolt.layers; layer++) {
    const y = baseY + 0.017 + layer * 0.032
    pushSlab(
      positions,
      colors,
      [x + layer * 0.006, y, z + layer * 0.004],
      [0.11, 0.03, 0.13],
      TABLE.yaw + bolt.yaw + layer * 0.08,
      layer === 0 ? dark : color,
    )
  }
  // 布头垂出案沿的一角
  pushSlab(
    positions,
    colors,
    [x + 0.035, baseY + 0.012, z + 0.07],
    [0.05, 0.012, 0.07],
    TABLE.yaw + bolt.yaw + 0.3,
    color,
  )
}

/** 线筐：藤筐里堆着几团染好的线 */
export function pushYarnBasket(positions: number[], colors: number[]): void {
  const { x, z, radius, height } = YARN_BASKET
  const y0 = BASE_Y + 0.003
  pushBeam(positions, colors, [x, y0, z], [x, y0 + height, z], radius, C.wood, 8, C.woodDark)
  pushRingBand(positions, colors, x, z, radius * 0.84, radius * 1.08, y0 + height - 0.008, 8, C.rope)
  const balls = [
    { dx: -0.035, dz: -0.015, color: CLOTH_COLORS[0]! },
    { dx: 0.02, dz: -0.03, color: CLOTH_COLORS[1]! },
    { dx: 0.01, dz: 0.03, color: CLOTH_COLORS[3]! },
    { dx: -0.02, dz: 0.012, color: CLOTH_COLORS[2]! },
  ]
  for (const ball of balls) {
    pushPebble(positions, colors, x + ball.dx, z + ball.dz, 0.033, 0.036, ball.color, y0 + height - 0.018)
  }
}

const LINE_DX = CLOTH_LINE.to.x - CLOTH_LINE.from.x
const LINE_DZ = CLOTH_LINE.to.z - CLOTH_LINE.from.z

function onLine(t: number, drop = 0): Vec3 {
  return [
    CLOTH_LINE.from.x + LINE_DX * t,
    BASE_Y + CLOTH_LINE.height - 0.06 * Math.min(t, 1 - t) - drop,
    CLOTH_LINE.from.z + LINE_DZ * t,
  ]
}

/** 晒布绳的木柱与绳 */
export function pushClothLineFrame(positions: number[], colors: number[]): void {
  for (const t of [0, 1]) {
    pushBeam(positions, colors, onLine(t, CLOTH_LINE.height), onLine(t), 0.012, C.wood, 5, C.endGrain)
  }
  pushBeam(positions, colors, onLine(0), onLine(0.5), 0.004, C.rope, 4)
  pushBeam(positions, colors, onLine(0.5), onLine(1), 0.004, C.rope, 4)
}

/** 晒布绳上的一幅布：`index` 按 `CLOTH_LINE.cloths` 表 */
export function pushClothLineCloth(positions: number[], colors: number[], index: number): void {
  const cloth = CLOTH_LINE.cloths[index]
  if (cloth === undefined) return
  const hint: Vec3 = [-LINE_DZ, 0, LINE_DX]
  const color = CLOTH_COLORS[cloth.color]!
  const stripe = CLOTH_COLORS[cloth.stripe]!
  const edge = 0.105
  const hem = cloth.length - 0.04
  quadSide(
    positions,
    colors,
    onLine(cloth.t - edge, hem),
    onLine(cloth.t + edge, hem),
    onLine(cloth.t + edge, 0),
    onLine(cloth.t - edge, 0),
    color,
    1,
    hint,
  )
  quadSide(
    positions,
    colors,
    onLine(cloth.t - edge, cloth.length),
    onLine(cloth.t + edge, cloth.length),
    onLine(cloth.t + edge, hem),
    onLine(cloth.t - edge, hem),
    stripe,
    1,
    hint,
  )
  // 两只木夹
  for (const side of [-1, 1]) {
    pushSlab(positions, colors, onLine(cloth.t + side * edge * 0.72), [0.012, 0.03, 0.016], 0.2, C.wood)
  }
}

/** 棚、织机、案台、线筐、晒布绳的软阴影 */
export const LOOM_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  loom: { x: LOOM.x, z: LOOM.z, radius: 0.4 },
  table: { x: TABLE.x, z: TABLE.z, radius: 0.36 },
  basket: { x: YARN_BASKET.x, z: YARN_BASKET.z, radius: 0.18 },
  line: {
    x: (CLOTH_LINE.from.x + CLOTH_LINE.to.x) / 2,
    z: (CLOTH_LINE.from.z + CLOTH_LINE.to.z) / 2,
    radius: 0.28,
  },
} as const

export function pushLoomShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    LOOM_SHADOW.tent,
    LOOM_SHADOW.loom,
    LOOM_SHADOW.table,
    LOOM_SHADOW.basket,
    LOOM_SHADOW.line,
  ])
}

/** 建一座织坊（建成态）：位置都以格心为原点 */
export function buildLoomGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work4', LOOM_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  for (let index = 0; index < LOOM_PATCHES.length; index++) {
    pushLoomPatch(bodyPositions, bodyColors, index)
  }
  pushLoomFrame(bodyPositions, bodyColors)
  pushLoomWeave(bodyPositions, bodyColors)
  pushClothTableFrame(bodyPositions, bodyColors)
  pushClothTableTop(bodyPositions, bodyColors)
  for (let index = 0; index < CLOTH_BOLTS.length; index++) {
    pushClothBolt(bodyPositions, bodyColors, index)
  }
  pushYarnBasket(bodyPositions, bodyColors)
  pushClothLineFrame(bodyPositions, bodyColors)
  for (let index = 0; index < CLOTH_LINE.cloths.length; index++) {
    pushClothLineCloth(bodyPositions, bodyColors, index)
  }

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushLoomShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'loom-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'loom-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'loom-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
