/**
 * 种植园（建成态）：田当中一顶 `work5` 档苗圃帐篷 —— 两道低腰带、裙边剪齿、圆窗、宽光门洞；
 * 左前一座两层的育苗架（上下各三盘苗，脚边一摞空盘），右前一口水槽，
 * 正前一摞藤筐装着刚摘的果、筐边还摊着几颗，右后一架挂着果串的晾架。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算：帐篷半径 0.37、高 0.88，其余家当最高 0.41；
 * 晾架 1.02 高、越过帐篷脊，是一格里最高的天际线标志。家当按四宫格视线沿轴摆，门前那条 45° 的路留空。
 *
 * 与其它建筑同一套做法：帐篷复用 `tentModel.ts`，木栏复用 `kit/fence.ts` 的围栏，
 * 明暗按三角形法线烘进顶点色，不依赖灯光；树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBeam,
  pushCone,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { quadSide } from '@src/game/models/kit/light'
import { TAU, localFrame, wobble, type Vec3 } from '@src/game/models/kit/geometry'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, type SwayRange } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  BASKETS,
  BENCH,
  FENCE,
  FRUIT_PILE,
  PLANTATION_TENT,
  RACK,
  SPROUTS,
  TENT,
  TRAYS,
  TRAY_STACK,
  TREES,
  TROUGH,
  type BasketSpot,
  type TraySpot,
} from '@src/game/models/buildings/plantationStyle'

const C = PALETTE

/** 一只苗盘：木盘 + 一层土，土上冒一排嫩芽（芽尖 / 根脚两色错开，才不像一排绿钉子） */
function pushTray(positions: number[], colors: number[], cx: number, cz: number, yaw: number, y: number): void {
  const body = 0.026
  pushSlab(positions, colors, [cx, y + body / 2, cz], [0.105, body, 0.125], yaw, C.woodDark)
  pushSlab(positions, colors, [cx, y + body + 0.002, cz], [0.09, 0.004, 0.11], yaw, C.dirt)
  const frame = localFrame(cx, cz, yaw)
  const top = y + body + 0.004
  for (let index = 0; index < SPROUTS.count; index++) {
    const along = (index - (SPROUTS.count - 1) / 2) * SPROUTS.spacing
    const jitter = wobble(index, 9)
    const [sx, sz] = frame(along, (jitter - 0.5) * 0.05)
    pushCone(
      positions,
      colors,
      sx,
      sz,
      SPROUTS.radius * (0.88 + jitter * 0.24),
      top,
      SPROUTS.height * (0.82 + jitter * 0.36),
      4,
      index % 2 === 0 ? C.sprout : C.sproutDark,
    )
  }
}

/** 育苗架的腿与层板：`legHeight` 是腿收到多高，`shelves` 是铺哪几块板 */
function pushBenchFrame(positions: number[], colors: number[], legHeight: number, shelves: readonly number[]): void {
  const frame = localFrame(BENCH.x, BENCH.z, BENCH.yaw)

  for (const [lx, lz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const [wx, wz] = frame(lx * (BENCH.width / 2 - 0.016), lz * (BENCH.depth / 2 - 0.016))
    pushBeam(
      positions,
      colors,
      [wx, BASE_Y, wz],
      [wx, BASE_Y + legHeight, wz],
      BENCH.legRadius,
      C.wood,
      5,
      C.endGrain,
    )
  }

  for (const y of shelves) {
    pushSlab(
      positions,
      colors,
      [BENCH.x, BASE_Y + y, BENCH.z],
      [BENCH.width, 0.016, BENCH.depth],
      BENCH.yaw,
      C.woodLight,
    )
  }
}

/** 育苗架的完整架身：四条腿收到上层板、两块层板都铺好（苗盘与空盘摞另算） */
export function pushSeedlingBenchFrame(positions: number[], colors: number[]): void {
  pushBenchFrame(positions, colors, BENCH.shelves[1]! + 0.03, BENCH.shelves)
}

/** 一只苗盘：`level` 是哪层板（0 下 / 1 上），`index` 是这层第几只 */
export function pushSeedlingTray(positions: number[], colors: number[], level: number, index: number): void {
  const tray = TRAYS[level]?.[index] as TraySpot | undefined
  if (tray === undefined) return
  const frame = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  const [wx, wz] = frame(tray.along, tray.across)
  const y = BASE_Y + BENCH.shelves[level]! + 0.008
  pushTray(positions, colors, wx, wz, BENCH.yaw, y)
}

/** 架脚边一摞空苗盘：每只偏一点，叠齐了就像一整块木头 */
export function pushSeedlingTrayStack(positions: number[], colors: number[]): void {
  const frame = localFrame(BENCH.x, BENCH.z, BENCH.yaw)
  const [stackX, stackZ] = frame(TRAY_STACK.x, TRAY_STACK.z)
  for (let index = 0; index < TRAY_STACK.count; index++) {
    const y = BASE_Y + 0.003 + index * TRAY_STACK.thickness
    pushSlab(
      positions,
      colors,
      [stackX + (index % 2 === 0 ? 0.003 : -0.004), y, stackZ],
      [0.105, 0.016, 0.125],
      BENCH.yaw + (index - 2) * 0.03,
      C.woodDark,
    )
  }
}

/** 育苗架：四条腿、两块层板；`full = false` 是建造中（只有腿与底下一块板） */
export function pushSeedlingBench(positions: number[], colors: number[], full = true): void {
  const topShelf = full ? BENCH.shelves[1]! : BENCH.shelves[0]!
  pushBenchFrame(positions, colors, topShelf + 0.03, full ? BENCH.shelves : [BENCH.shelves[0]!])
  if (!full) return

  for (let level = 0; level < TRAYS.length; level++) {
    for (let index = 0; index < (TRAYS[level]?.length ?? 0); index++) {
      pushSeedlingTray(positions, colors, level, index)
    }
  }
  pushSeedlingTrayStack(positions, colors)
}

/** 水槽：槽帮四块板、槽底一块、两条腿，水离口沿两指 */
export function pushTrough(positions: number[], colors: number[]): void {
  const frame = localFrame(TROUGH.x, TROUGH.z, TROUGH.yaw)
  const { length, width, wall, height } = TROUGH
  const half = length / 2
  const halfWidth = width / 2
  const y0 = BASE_Y + 0.002
  const [cx, cz] = frame(0, 0)

  pushSlab(positions, colors, [cx, y0 + 0.008, cz], [length, 0.016, width], TROUGH.yaw, C.wood)
  for (const side of [-1, 1]) {
    const [wx, wz] = frame(0, side * (halfWidth - wall / 2))
    pushSlab(positions, colors, [wx, y0 + height / 2, wz], [length, height, wall], TROUGH.yaw, C.wood)
    // 口沿一道压边：槽帮顶上那条亮线，35° 看下去才分得出口沿与水面
    const [rx0, rz0] = frame(-half, side * (halfWidth - wall / 2))
    const [rx1, rz1] = frame(half, side * (halfWidth - wall / 2))
    pushBeam(positions, colors, [rx0, y0 + height + 0.006, rz0], [rx1, y0 + height + 0.006, rz1], 0.011, C.woodLight, 5)
  }
  // 长帮腰上一道横压条：一道平板墙太闷，靠这道暗缝分上下
  for (const side of [-1, 1]) {
    const [rx0, rz0] = frame(-half, side * (halfWidth + 0.002))
    const [rx1, rz1] = frame(half, side * (halfWidth + 0.002))
    pushBeam(positions, colors, [rx0, y0 + height * 0.52, rz0], [rx1, y0 + height * 0.52, rz1], 0.005, C.woodDark, 5)
  }
  for (const side of [-1, 1]) {
    const [wx, wz] = frame(side * (half - wall / 2), 0)
    pushSlab(
      positions,
      colors,
      [wx, y0 + height / 2, wz],
      [wall, height, width - wall * 2],
      TROUGH.yaw,
      C.wood,
    )
  }
  // 两条腿：把槽底从地上架起来，下面那条缝让整口槽自己有影子
  for (const side of [-1, 1]) {
    const [fx, fz] = frame(side * (half * 0.55), 0)
    pushBeam(positions, colors, [fx, BASE_Y, fz], [fx, y0 + 0.02, fz], 0.014, C.wood, 5, C.endGrain)
  }

  const waterY = y0 + height - TROUGH.waterDrop
  pushSlab(
    positions,
    colors,
    [cx, waterY, cz],
    [length - wall * 2 - 0.03, 0.004, width - wall * 2 - 0.03],
    TROUGH.yaw,
    C.water,
  )
}

/** 一只藤筐：下窄上宽的编筐、口沿一圈压边、腰上一道编箍，里面露出几颗红果。`seed` 定筐里果的摆法 */
export function pushBasketAt(positions: number[], colors: number[], spot: BasketSpot, seed: number): void {
  const { x, z, radius, height, produce } = spot
  const y0 = BASE_Y + 0.002
  const top = y0 + height
  const bottom = radius * 0.68
  const sides = 8
  const ringAt = (r: number, y: number, index: number): Vec3 => {
    const angle = (index / sides) * TAU
    return [x + Math.cos(angle) * r, y, z + Math.sin(angle) * r]
  }
  for (let index = 0; index < sides; index++) {
    const angle = ((index + 0.5) / sides) * TAU
    quadSide(
      positions,
      colors,
      ringAt(bottom, y0, index),
      ringAt(bottom, y0, index + 1),
      ringAt(radius, top, index + 1),
      ringAt(radius, top, index),
      C.endGrain,
      1,
      [Math.cos(angle), 0.25, Math.sin(angle)],
    )
  }
  pushDisc(positions, colors, x, z, bottom, sides, y0, C.woodDark, 0.85, seed)
  // 口沿压边 + 腰上一道编箍：藤筐的「编」就靠这两圈
  pushRingBand(positions, colors, x, z, radius * 0.84, radius * 1.03, top + 0.002, sides, C.woodDark)
  pushRingBand(
    positions,
    colors,
    x,
    z,
    (bottom + radius) / 2 - 0.009,
    (bottom + radius) / 2 + 0.004,
    y0 + height * 0.4,
    sides,
    C.woodDark,
    0.9,
  )
  // 筐里的果：只露头，压得比口沿低一点
  for (let index = 0; index < produce; index++) {
    const angle = (index / produce) * TAU + seed
    const distance = radius * (0.18 + ((index * 3) % 5) * 0.09)
    pushPebble(
      positions,
      colors,
      x + Math.cos(angle) * distance,
      z + Math.sin(angle) * distance,
      0.015 + ((index * 5) % 3) * 0.002,
      0.018,
      index % 2 === 0 ? C.fruit : C.fruitDark,
      top - 0.012,
    )
  }
}

/** 藤筐一摞 */
export function pushBaskets(positions: number[], colors: number[], spots: readonly BasketSpot[] = BASKETS): void {
  spots.forEach((spot, index) => pushBasketAt(positions, colors, spot, index))
}

/** 筐边摊着的一颗红果：`index` 按 `FRUIT_PILE` 表 —— 施工动画一颗颗摊开时用 */
export function pushFruitAt(positions: number[], colors: number[], index: number): void {
  const fruit = FRUIT_PILE[index]
  if (fruit === undefined) return
  const y = BASE_Y + 0.002 + (fruit.level === 1 ? fruit.radius * 1.5 : 0)
  pushPebble(
    positions,
    colors,
    fruit.x,
    fruit.z,
    fruit.radius,
    fruit.radius * 0.86,
    fruit.level === 1 ? C.fruit : C.fruitDark,
    y,
  )
}

/** 筐边摊着的红果：一层在地上、一两颗压在缝里 —— 收下来的先晾在这儿 */
export function pushFruitPile(positions: number[], colors: number[]): void {
  for (let index = 0; index < FRUIT_PILE.length; index++) pushFruitAt(positions, colors, index)
}

/** 晾架的两根立柱 */
export function pushDryingRackPosts(positions: number[], colors: number[]): void {
  const topOf = (post: { readonly x: number; readonly z: number }): Vec3 => [
    post.x,
    BASE_Y + RACK.height,
    post.z,
  ]
  for (const post of RACK.posts) {
    pushBeam(
      positions,
      colors,
      [post.x, BASE_Y, post.z],
      topOf(post),
      RACK.postRadius,
      C.woodDark,
      6,
      C.woodLight,
    )
  }
}

/** 晾架的横梁与梁上的藤叶：一撮撮压在梁顶，两色错开才不像一排绿球 */
export function pushDryingRackBeam(positions: number[], colors: number[]): void {
  const [a, b] = RACK.posts
  const topY = BASE_Y + RACK.height
  pushBeam(positions, colors, [a.x, topY, a.z], [b.x, topY, b.z], RACK.beamRadius, C.wood, 5, C.woodDark)
  RACK.vines.forEach((vine, index) => {
    pushPebble(
      positions,
      colors,
      a.x + (b.x - a.x) * vine.t,
      a.z + (b.z - a.z) * vine.t,
      vine.radius,
      vine.radius * 0.8,
      index % 2 === 0 ? C.sprout : C.sproutDark,
      BASE_Y + RACK.height + 0.006,
    )
  })
}

/**
 * 晾架梁下挂的果串：细绳垂下来，串上几颗果，顶上搭一片叶盖住绳头。
 * 返回果串的风摆段：挂点柔度 0、串底最大，两串幅度错开相位才不齐步晃。
 */
export function pushDryingRackBunches(positions: number[], colors: number[]): SwayRange[] {
  const [a, b] = RACK.posts
  const sway: SwayRange[] = []
  RACK.bunches.forEach((bunch, index) => {
    const x = a.x + (b.x - a.x) * bunch.t
    const z = a.z + (b.z - a.z) * bunch.t
    const knot = BASE_Y + RACK.height - bunch.drop
    const ropeStart = positions.length / 3
    pushBeam(positions, colors, [x, BASE_Y + RACK.height - 0.012, z], [x, knot, z], 0.004, C.rope, 4)
    const fruitStart = positions.length / 3
    for (let i = 0; i < bunch.count; i++) {
      pushPebble(
        positions,
        colors,
        x,
        z,
        0.032,
        0.04,
        (i + index) % 2 === 0 ? C.fruit : C.fruitDark,
        knot - 0.04 - i * 0.036,
      )
    }
    pushPebble(positions, colors, x, z, 0.04, 0.03, C.sprout, knot - 0.008)
    // 绳子的柔度沿垂挂方向线性放大（挂点 0 → 结头给满），果串整块同柔度、同相位，
    // 才是整串荡而不是每颗果各晃各的；两串幅度略差，相位错开不齐步。吃本体那份风摆材质
    const attachY = BASE_Y + RACK.height - 0.012
    const amp = index === 0 ? 5.5 : 4.8
    sway.push({
      start: ropeStart,
      end: fruitStart,
      flex: (y) => Math.max(0, (attachY - y) / bunch.drop) * amp,
    })
    sway.push({ start: fruitStart, end: positions.length / 3, flex: amp })
  })
  return sway
}

/**
 * 晾架：两根立柱、一根横梁；`built` 为 false 只立两根柱（梁还没上）。
 * 梁上爬着藤叶，梁下挂着果串 —— 收下来的果先挂在架上风干。
 */
export function pushDryingRack(positions: number[], colors: number[], built = true): SwayRange[] {
  pushDryingRackPosts(positions, colors)
  if (!built) return []
  pushDryingRackBeam(positions, colors)
  return pushDryingRackBunches(positions, colors)
}

/** 育苗架、水槽、藤筐、晾架脚下各垫一片踩实的土：木头压青草，靠这圈土才分得开 */
export const PLANTATION_PATCHES = [
  { x: BENCH.x, z: BENCH.z, radius: 0.21, sides: 12, seed: 3 },
  { x: TROUGH.x, z: TROUGH.z, radius: 0.16, sides: 10, seed: 5 },
  { x: -0.18, z: 0.61, radius: 0.19, sides: 10, seed: 7 },
  {
    x: (RACK.posts[0].x + RACK.posts[1].x) / 2,
    z: (RACK.posts[0].z + RACK.posts[1].z) / 2,
    radius: 0.17,
    sides: 10,
    seed: 2,
  },
] as const

/** 一片踩实的土：`index` 按 `PLANTATION_PATCHES` 表 —— 施工动画一片片踩出时用 */
export function pushPlantationPatch(positions: number[], colors: number[], index: number): void {
  const patch = PLANTATION_PATCHES[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, patch.sides, PATCH_Y, C.dirt, 1, patch.seed)
}

export function pushPlantationPatches(positions: number[], colors: number[]): void {
  for (let index = 0; index < PLANTATION_PATCHES.length; index++) {
    pushPlantationPatch(positions, colors, index)
  }
}

/** 帐篷、育苗架、水槽、藤筐、晾架各自的软阴影（树影由树那套自己画） */
export const PLANTATION_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  bench: { x: BENCH.x, z: BENCH.z, radius: 0.44 },
  trough: { x: TROUGH.x, z: TROUGH.z, radius: 0.34 },
  baskets: { x: -0.17, z: 0.63, radius: 0.32 },
  rack: {
    x: (RACK.posts[0].x + RACK.posts[1].x) / 2,
    z: (RACK.posts[0].z + RACK.posts[1].z) / 2,
    radius: 0.32,
  },
} as const

export function pushPlantationShadow(
  positions: number[],
  options: { readonly bench?: boolean; readonly trough?: boolean; readonly baskets?: boolean } = {},
): void {
  const { bench = true, trough = true, baskets = true } = options
  pushSoftShadow(positions, [
    PLANTATION_SHADOW.tent,
    ...(bench ? [PLANTATION_SHADOW.bench] : []),
    ...(trough ? [PLANTATION_SHADOW.trough] : []),
    ...(baskets ? [PLANTATION_SHADOW.baskets] : []),
    PLANTATION_SHADOW.rack,
  ])
}

/** 建一座种植园（建成态）：位置都以格心为原点 */
export function buildPlantationGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work5', PLANTATION_TENT)
  pushFence(bodyPositions, bodyColors, FENCE)
  pushPlantationPatches(bodyPositions, bodyColors)
  pushSeedlingBenchFrame(bodyPositions, bodyColors)
  for (let level = 0; level < TRAYS.length; level++) {
    for (let index = 0; index < (TRAYS[level]?.length ?? 0); index++) {
      pushSeedlingTray(bodyPositions, bodyColors, level, index)
    }
  }
  pushSeedlingTrayStack(bodyPositions, bodyColors)
  pushTrough(bodyPositions, bodyColors)
  pushBaskets(bodyPositions, bodyColors)
  pushFruitPile(bodyPositions, bodyColors)
  pushDryingRackPosts(bodyPositions, bodyColors)
  pushDryingRackBeam(bodyPositions, bodyColors)
  const rackSway = pushDryingRackBunches(bodyPositions, bodyColors)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushTentGlow(glowPositions, glowColors, TENT, tentSway, { floorY: GLOW_Y })

  const shadowPositions: number[] = []
  pushPlantationShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'plantation-body', [
        ...tentSwayRanges(tentSway, TENT),
        ...rackSway,
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'plantation-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'plantation-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
