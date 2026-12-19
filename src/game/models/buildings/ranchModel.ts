/**
 * 牧场（建成态）：一圈羊栏围着小剪毛棚、三层草垛、剪毛台、饮水槽与三捆羊毛。
 *
 * 比例按一格地（HEX_SIZE = 1）算：棚半径 0.29、高 0.7，草垛约 0.3 高，
 * 其余家当最高 0.18；两段弧栏，正面留进出口。
 *
 * 与其它建筑同一套做法：棚复用 `tentModel.ts`，栏复用 `kit/fence.ts`，
 * 明暗按三角形法线烘进顶点色；树走 `treeModel.ts`，会摆、会换季。
 * 拆成三份几何 —— 本体、阴影、门洞暖光；件都拆成 push 函数，建成态与施工骨架共用。
 */
import { Color } from 'three/webgpu'
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushDisc,
  pushPebble,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { buildingGeometryOf, localFrame } from '@src/game/models/kit/geometry'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  BENCH,
  FENCE,
  HAYSTACK,
  HAY_LAYERS,
  HAY_TUFTS,
  RANCH_TENT,
  TENT,
  TREES,
  TROUGH,
  WOOL_BALES,
} from '@src/game/models/buildings/ranchStyle'

const C = PALETTE

/** 帆布卷搁在棚脚边的角度（弧度）：工地态与施工骨架共用 */
export const RANCH_ROLL_ANGLE = 0.35

/** 草黄三档：草垛亮面 / 草面 / 压暗的草缝 */
const HAY = new Color('#d9b45a')
const HAY_LIGHT = new Color('#ecd082')
const HAY_DARK = new Color('#b58a3e')

/** 羊毛与绳：羊毛本色三档 */
const WOOL = new Color('#f1e7cc')
const WOOL_DARK = new Color('#cdbf9d')
const ROPE = PALETTE.rope

/** 剪毛工具：熟铁深色与木柄 */
const IRON = new Color('#5b5550')

/** 棚、草垛、剪毛台、水槽、羊毛捆脚下踩实的土 */
export const RANCH_PATCHES = [
  { x: HAYSTACK.x, z: HAYSTACK.z, radius: 0.23, sides: 12, seed: 3 },
  { x: BENCH.x, z: BENCH.z, radius: 0.21, sides: 10, seed: 5 },
  { x: TROUGH.x, z: TROUGH.z, radius: 0.18, sides: 10, seed: 7 },
  { x: -0.1, z: 0.52, radius: 0.2, sides: 10, seed: 9 },
] as const

/** 一片踩实的土：`index` 按 `RANCH_PATCHES` 表 —— 施工动画一片片踩出时用 */
export function pushRanchPatch(positions: number[], colors: number[], index: number): void {
  const patch = RANCH_PATCHES[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, patch.sides, PATCH_Y, C.dirt, 1, patch.seed)
}

/** 一层草垛：方草垛 + 两道捆草绳 + 边角翘出的草梗，`index` 按 `HAY_LAYERS` 表 */
export function pushHayLayer(positions: number[], colors: number[], index: number): void {
  const layer = HAY_LAYERS[index]
  if (layer === undefined) return
  const [w, h, d] = layer.size
  const yaw = HAYSTACK.yaw + layer.yaw
  const y = BASE_Y + 0.003 + layer.y + h / 2
  const cap = h * 0.34
  pushSlab(
    positions,
    colors,
    [HAYSTACK.x, y - cap / 2, HAYSTACK.z],
    [w, h - cap, d],
    yaw,
    index === 0 ? HAY_DARK : HAY,
  )
  pushSlab(
    positions,
    colors,
    [HAYSTACK.x, y + (h - cap) / 2, HAYSTACK.z],
    [w * 0.96, cap, d * 0.96],
    yaw,
    index === 2 ? HAY_LIGHT : HAY,
  )
  const at = localFrame(HAYSTACK.x, HAYSTACK.z, yaw)
  for (const side of [-1, 1]) {
    const [bx, bz] = at(side * w * 0.24, 0)
    pushSlab(
      positions,
      colors,
      [bx, y, bz],
      [0.016, h + 0.008, d + 0.008],
      yaw,
      ROPE,
    )
  }
  // 草梗从边角探出来
  for (const side of [-1, 1]) {
    const [sx, sz] = at(side * (w / 2 + 0.012), d * 0.18)
    pushBeam(
      positions,
      colors,
      [sx, y + h * 0.15, sz],
      [sx + side * 0.035, y + h * 0.42, sz + 0.012],
      0.005,
      HAY_LIGHT,
      4,
    )
  }
}

/** 剪毛台的腿与横撑 */
export function pushShearingBenchFrame(positions: number[], colors: number[]): void {
  const at = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  for (const [lx, lz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const [x, z] = at(lx * (BENCH.width / 2 - 0.02), lz * (BENCH.depth / 2 - 0.02))
    pushBeam(positions, colors, [x, BASE_Y, z], [x, BASE_Y + BENCH.height, z], 0.014, C.wood, 5, C.endGrain)
  }
  const [ax, az] = at(-BENCH.width / 2 + 0.02, 0)
  const [bx, bz] = at(BENCH.width / 2 - 0.02, 0)
  pushBeam(positions, colors, [ax, BASE_Y + BENCH.height * 0.42, az], [bx, BASE_Y + BENCH.height * 0.42, bz], 0.011, C.woodDark, 5)
}

/** 剪毛台面 */
export function pushShearingBenchTop(positions: number[], colors: number[]): void {
  pushSlab(
    positions,
    colors,
    [BENCH.x, BASE_Y + BENCH.height + 0.012, BENCH.z],
    [BENCH.width, 0.024, BENCH.depth],
    BENCH.yaw,
    C.woodLight,
  )
}

/** 台面家当：一团折好的新羊毛、一把剪刀与一把木梳 */
export function pushShearingTools(positions: number[], colors: number[]): void {
  const at = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  const top = BASE_Y + BENCH.height + 0.024
  const [fx, fz] = at(-0.07, -0.015)
  pushSlab(positions, colors, [fx, top + 0.017, fz], [0.105, 0.03, 0.095], BENCH.yaw + 0.12, WOOL)
  pushSlab(positions, colors, [fx, top + 0.04, fz], [0.085, 0.024, 0.075], BENCH.yaw - 0.08, WOOL_DARK)
  const [sx, sz] = at(0.085, 0.02)
  for (const side of [-1, 1]) {
    pushBeam(
      positions,
      colors,
      [sx - side * 0.018, top + 0.008, sz - 0.012],
      [sx + side * 0.035, top + 0.018, sz + 0.034],
      0.006,
      IRON,
      4,
    )
  }
  pushBeam(
    positions,
    colors,
    [sx - 0.045, top + 0.01, sz + 0.035],
    [sx + 0.045, top + 0.01, sz + 0.035],
    0.007,
    C.woodDark,
    4,
    C.endGrain,
  )
}

/** 饮水槽：槽底、四帮与一角水面，两条短腿架在草地上 */
export function pushRanchTrough(positions: number[], colors: number[]): void {
  const at = localFrame(TROUGH.x, TROUGH.z, TROUGH.yaw)
  const { length, width, wall, height } = TROUGH
  const half = length / 2
  const halfWidth = width / 2
  const y0 = BASE_Y + 0.002
  const [cx, cz] = at(0, 0)
  pushSlab(positions, colors, [cx, y0 + 0.012, cz], [length, 0.024, width], TROUGH.yaw, C.woodDark)
  for (const side of [-1, 1]) {
    const [wx, wz] = at(0, side * (halfWidth - wall / 2))
    pushSlab(positions, colors, [wx, y0 + height / 2, wz], [length, height, wall], TROUGH.yaw, C.wood)
    const [lx, lz] = at(side * (half - wall / 2), 0)
    pushSlab(positions, colors, [lx, y0 + height / 2, lz], [wall, height, width], TROUGH.yaw, C.woodDark)
  }
  pushSlab(
    positions,
    colors,
    [cx, y0 + height - 0.016, cz],
    [length - wall * 2, 0.01, width - wall * 2],
    TROUGH.yaw,
    C.water,
  )
  for (const side of [-1, 1]) {
    const [lx, lz] = at(side * (half - 0.06), 0)
    pushBeam(positions, colors, [lx, y0 + 0.01, lz], [lx, y0 - 0.02, lz], 0.014, C.woodDark, 5, C.endGrain)
  }
}

/** 一捆羊毛：横卧的卷包，两头收口、拦腰两道绳，`index` 按 `WOOL_BALES` 表 */
export function pushWoolBale(positions: number[], colors: number[], index: number): void {
  const bale = WOOL_BALES[index]
  if (bale === undefined) return
  const at = localFrame(bale.x, bale.z, bale.yaw)
  const y = BASE_Y + 0.003 + bale.radius
  const [ax, az] = at(-bale.length / 2, 0)
  const [bx, bz] = at(bale.length / 2, 0)
  pushBeam(positions, colors, [ax, y, az], [bx, y, bz], bale.radius, WOOL, 8, WOOL_DARK)
  for (const side of [-1, 1]) {
    const [tx, tz] = at(side * bale.length * 0.22, 0)
    pushSlab(
      positions,
      colors,
      [tx, y, tz],
      [0.018, bale.radius * 2 + 0.012, bale.radius * 2 + 0.012],
      bale.yaw,
      ROPE,
    )
  }
}

/** 场内垫脚的小石子 */
export function pushRanchPebble(positions: number[], colors: number[]): void {
  pushPebble(positions, colors, 0.16, 0.14, 0.035, 0.03, C.stone, PATCH_Y + 0.002)
}

/** 一簇草：两三根草叶从泥里冒出来，`index` 按 `HAY_TUFTS` 表 */
export function pushHayTuft(positions: number[], colors: number[], index: number): void {
  const tuft = HAY_TUFTS[index]
  if (tuft === undefined) return
  for (let blade = 0; blade < 3; blade++) {
    const angle = (blade / 3) * Math.PI * 2
    const dx = Math.cos(angle) * 0.018
    const dz = Math.sin(angle) * 0.018
    pushBeam(
      positions,
      colors,
      [tuft.x, BASE_Y, tuft.z],
      [tuft.x + dx, BASE_Y + 0.075 + (blade % 2) * 0.02, tuft.z + dz],
      0.006,
      blade % 2 === 0 ? HAY : HAY_DARK,
      4,
    )
  }
}

/** 棚、草垛、剪毛台、水槽、三捆羊毛各自的软阴影（树影由树那套自己画） */
export const RANCH_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  haystack: { x: HAYSTACK.x, z: HAYSTACK.z, radius: 0.52 },
  bench: { x: BENCH.x, z: BENCH.z, radius: 0.36 },
  trough: { x: TROUGH.x, z: TROUGH.z, radius: 0.32 },
  bales: WOOL_BALES.map((bale) => ({ x: bale.x, z: bale.z, radius: 0.23 })),
} as const

export function pushRanchShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    RANCH_SHADOW.tent,
    RANCH_SHADOW.haystack,
    RANCH_SHADOW.bench,
    RANCH_SHADOW.trough,
    ...RANCH_SHADOW.bales,
  ])
}

/** 建一座牧场（建成态）：位置都以格心为原点 */
export function buildRanchGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work3', RANCH_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  for (let index = 0; index < RANCH_PATCHES.length; index++) {
    pushRanchPatch(bodyPositions, bodyColors, index)
  }
  pushShearingBenchFrame(bodyPositions, bodyColors)
  pushShearingBenchTop(bodyPositions, bodyColors)
  pushShearingTools(bodyPositions, bodyColors)
  for (let index = 0; index < HAY_LAYERS.length; index++) {
    pushHayLayer(bodyPositions, bodyColors, index)
  }
  pushRanchTrough(bodyPositions, bodyColors)
  for (let index = 0; index < WOOL_BALES.length; index++) {
    pushWoolBale(bodyPositions, bodyColors, index)
  }
  for (let index = 0; index < HAY_TUFTS.length; index++) {
    pushHayTuft(bodyPositions, bodyColors, index)
  }

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushRanchShadow(shadowPositions)

  pushRanchPebble(bodyPositions, bodyColors)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'ranch-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'ranch-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'ranch-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
