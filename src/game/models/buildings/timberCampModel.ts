/**
 * 伐木场升级（植树）：两格打通 —— 主格原样就是伐木场（构件从 `lumberCampModel` 借，
 * 帐篷 / 木栏 / 锯棚 / 原木垛一件不改），隔壁那格是补种的院子。
 *
 * 院子里的活儿从育苗排到定植：床里两行苗、案上拌土装苗、一捆光杆苗靠着后栏、
 * 桶里存着浇定植水、坑里刚栽下一棵支着三根桩的幼树 —— 从远到近就是种树这一套动作的顺序。
 *
 * 与其它建筑同一套做法：明暗按三角形法线烘进顶点色，不依赖灯光；
 * 树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。拆成三份几何 —— 本体、阴影、门洞暖光。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import {
  pushBarrel,
  pushBeam,
  pushCone,
  pushDisc,
  pushPebble,
  pushRingBand,
  pushSlab,
} from '@src/game/models/kit/primitives'
import { TAU, buildingGeometryOf, localFrame, wobble } from '@src/game/models/kit/geometry'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import {
  pushLumberCamp,
  pushLumberCampGlow,
  pushLumberShadow,
} from '@src/game/models/buildings/lumberCampModel'
import { TENT, TREES as CAMP_TREES } from '@src/game/models/buildings/lumberCampStyle'
import { TIMBER_TENT } from '@src/game/models/buildings/timberCampStyle'
import {
  BARREL,
  BENCH,
  BED,
  BUNDLE,
  CLODS,
  PEBBLES,
  PIT,
  SPADE,
  YARD_FENCE,
  YARD_GROUND,
  YARD_TREES,
  type BenchSpot,
  type PlantingPitSpot,
  type SaplingBundleSpot,
  type SeedBedSpot,
  type SpadeSpot,
} from '@src/game/models/buildings/timberCampStyle'
import { tentSwayRanges } from '@src/game/models/parts/tentModel'

const C = PALETTE

/** 一株苗：细枝 + 两节圆锥的嫩叶。高的那几株像小树，矮的还只是芽 */
function pushSeedling(
  positions: number[],
  colors: number[],
  x: number,
  z: number,
  y: number,
  scale: number,
): void {
  pushBeam(positions, colors, [x, y, z], [x, y + 0.05 * scale, z], 0.004, C.bark, 4)
  pushCone(positions, colors, x, z, 0.03 * scale, y + 0.02 * scale, 0.07 * scale, 5, C.sproutDark)
  pushCone(positions, colors, x, z, 0.02 * scale, y + 0.06 * scale, 0.05 * scale, 4, C.sprout)
}

/** 育苗床的木框床身：一圈矮木框，框里是土 —— 抬高一点，才有侧面可以吃光 */
export function pushSeedBedBox(
  positions: number[],
  colors: number[],
  bed: SeedBedSpot,
): void {
  const at = localFrame(bed.x, bed.z, bed.yaw)
  const halfLength = bed.length / 2
  const halfWidth = bed.width / 2
  pushSlab(
    positions,
    colors,
    [bed.x, BASE_Y + 0.024, bed.z],
    [bed.length, 0.05, bed.width],
    bed.yaw,
    C.wood,
  )
  // 框口两道亮一档的压边：35° 看下去才分得出「框」与「土」
  for (const side of [-1, 1]) {
    const [fromX, fromZ] = at(-halfLength, side * halfWidth)
    const [toX, toZ] = at(halfLength, side * halfWidth)
    pushBeam(
      positions,
      colors,
      [fromX, BASE_Y + 0.052, fromZ],
      [toX, BASE_Y + 0.052, toZ],
      0.01,
      C.woodLight,
      5,
    )
  }
}

/** 育苗床里翻过的土：压在木框口里面 */
export function pushSeedBedSoil(
  positions: number[],
  colors: number[],
  bed: SeedBedSpot,
): void {
  pushSlab(
    positions,
    colors,
    [bed.x, BASE_Y + 0.05, bed.z],
    [bed.length - 0.05, 0.008, bed.width - 0.05],
    bed.yaw,
    C.soilDark,
  )
}

/** 苗床里两行六株苗：行内等分、高矮错开 */
export function pushSeedBedSeedlings(
  positions: number[],
  colors: number[],
  bed: SeedBedSpot,
): void {
  const at = localFrame(bed.x, bed.z, bed.yaw)
  const columns = 3
  for (const row of [-1, 1]) {
    for (let column = 0; column < columns; column++) {
      const along = (column - (columns - 1) / 2) * (bed.length / (columns + 0.4))
      const [x, z] = at(along, row * bed.width * 0.24)
      pushSeedling(positions, colors, x, z, BASE_Y + 0.054, 0.8 + wobble(column * 3 + row + 5, 7) * 0.4)
    }
  }
}

/**
 * 育苗床：一圈矮木框压着翻过的土，土上两行苗（行内等分，高矮错开）。
 * `filled = false` 是建造中：框钉好了，土还没填。
 */
function pushSeedBed(
  positions: number[],
  colors: number[],
  bed: SeedBedSpot,
  filled = true,
): void {
  if (filled) {
    pushSeedBedBox(positions, colors, bed)
    pushSeedBedSoil(positions, colors, bed)
    pushSeedBedSeedlings(positions, colors, bed)
    return
  }
  // 建造中：只有钉在地上的四条框，土还没填
  const at = localFrame(bed.x, bed.z, bed.yaw)
  const halfLength = bed.length / 2
  const halfWidth = bed.width / 2
  for (const side of [-1, 1]) {
    const [longFromX, longFromZ] = at(-halfLength, side * halfWidth)
    const [longToX, longToZ] = at(halfLength, side * halfWidth)
    pushBeam(positions, colors, [longFromX, BASE_Y + 0.01, longFromZ], [longToX, BASE_Y + 0.01, longToZ], 0.012, C.wood, 5)
    const [shortFromX, shortFromZ] = at(side * halfLength, -halfWidth)
    const [shortToX, shortToZ] = at(side * halfLength, halfWidth)
    pushBeam(positions, colors, [shortFromX, BASE_Y + 0.01, shortFromZ], [shortToX, BASE_Y + 0.01, shortToZ], 0.012, C.woodLight, 5)
  }
}

/** 拌土案子的架子：四条腿扛一块台面 */
export function pushPottingBenchFrame(
  positions: number[],
  colors: number[],
  spot: BenchSpot,
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const top = BASE_Y + spot.height
  for (const [sideX, sideZ] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const [x, z] = at(sideX * (spot.width / 2 - 0.02), sideZ * (spot.depth / 2 - 0.02))
    pushBeam(positions, colors, [x, BASE_Y * 0.6, z], [x, top, z], 0.012, C.wood, 5, C.endGrain)
  }
  pushSlab(
    positions,
    colors,
    [spot.x, top + 0.008, spot.z],
    [spot.width, 0.016, spot.depth],
    spot.yaw,
    C.woodLight,
  )
}

/** 案子台面上那盘湿土与三株苗 */
export function pushPottingBenchTray(
  positions: number[],
  colors: number[],
  spot: BenchSpot,
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const top = BASE_Y + spot.height
  const [trayX, trayZ] = at(-0.08, 0)
  pushSlab(positions, colors, [trayX, top + 0.025, trayZ], [0.17, 0.018, 0.15], spot.yaw, C.woodDark)
  pushSlab(positions, colors, [trayX, top + 0.036, trayZ], [0.15, 0.006, 0.13], spot.yaw, C.soilDark)
  for (let index = 0; index < 3; index++) {
    const [x, z] = at(-0.08 + (index - 1) * 0.05, 0)
    pushSeedling(positions, colors, x, z, top + 0.039, 0.85)
  }
}

/** 案子台面另一头那只装土的木箱，箱口抹平 */
export function pushPottingBenchCrate(
  positions: number[],
  colors: number[],
  spot: BenchSpot,
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  const top = BASE_Y + spot.height
  const [crateX, crateZ] = at(0.1, 0.04)
  pushSlab(positions, colors, [crateX, top + 0.033, crateZ], [0.13, 0.05, 0.11], spot.yaw, C.wood)
  pushSlab(positions, colors, [crateX, top + 0.06, crateZ], [0.11, 0.006, 0.09], spot.yaw, C.soilDark)
}

/**
 * 拌土的案子：四条腿扛一块台面，台面上一盘湿土插着三株苗，另一头一只装土的木箱。
 * `full = false` 是建造中：腿与台面搭好了，台面上的家什还没摆。
 */
function pushPottingBench(
  positions: number[],
  colors: number[],
  spot: BenchSpot,
  full = true,
): void {
  pushPottingBenchFrame(positions, colors, spot)
  if (!full) return
  pushPottingBenchTray(positions, colors, spot)
  pushPottingBenchCrate(positions, colors, spot)
}

/** 一捆光杆苗：根部扎着、梢头朝后栏靠过去，脚下一片湿土 */
export function pushSaplingBundle(
  positions: number[],
  colors: number[],
  spot: SaplingBundleSpot,
): void {
  const at = localFrame(spot.x, spot.z, spot.yaw)
  for (let index = 0; index < spot.count; index++) {
    const spread = index / (spot.count - 1) - 0.5
    // 根扎在一起、梢头散开：平行的一排会读成栅栏，扇面才像一捆苗
    const [footX, footZ] = at(spread * 0.05, (wobble(index, 11) - 0.5) * 0.03)
    const [tipX, tipZ] = at(spread * 0.2, -spot.lean * (0.86 + wobble(index, 4) * 0.28))
    pushBeam(
      positions,
      colors,
      [footX, BASE_Y, footZ],
      [tipX, BASE_Y + spot.height * (0.9 + wobble(index, 7) * 0.2), tipZ],
      0.009,
      index % 2 === 0 ? C.bark : C.wood,
      4,
      C.endGrain,
    )
  }
  // 根上一块裹着麻布的湿土，扎绳在离地一掌高的地方
  pushPebble(positions, colors, spot.x, spot.z, 0.062, 0.05, C.canvasShade, PATCH_Y + 0.004)
  const [tieX, tieZ] = at(0, -spot.lean * (0.11 / spot.height))
  pushRingBand(positions, colors, tieX, tieZ, 0.038, 0.052, BASE_Y + 0.11, 8, C.rope)
  pushDisc(positions, colors, spot.x, spot.z, 0.1, 8, PATCH_Y, C.dirt, 0.95, 3)
}

/** 定植坑：坑外一圈踩实的土、坑里压深一档，挖出来的土堆在坑边 */
export function pushPlantingPit(
  positions: number[],
  colors: number[],
  spot: PlantingPitSpot,
): void {
  pushDisc(positions, colors, spot.x, spot.z, spot.radius, 10, PATCH_Y, C.dirt, 1, 2)
  pushDisc(positions, colors, spot.x, spot.z, spot.radius * 0.74, 9, PATCH_Y + 0.0008, C.soilDark, 0.95, 4)
  pushPebble(
    positions,
    colors,
    spot.x - spot.radius * 1.35,
    spot.z - spot.radius * 0.5,
    0.07,
    0.032,
    C.soilDark,
    PATCH_Y + 0.004,
  )
  pushPebble(
    positions,
    colors,
    spot.x - spot.radius * 1.05,
    spot.z - spot.radius * 0.95,
    0.045,
    0.024,
    C.dirt,
    PATCH_Y + 0.003,
  )
}

/** 定植坑边的三根桩：脚外撇、头往里收，离地三分之二处一道麻绳圈住 */
export function pushSaplingStakes(
  positions: number[],
  colors: number[],
  spot: PlantingPitSpot,
): void {
  for (let index = 0; index < 3; index++) {
    const angle = (index / 3) * TAU + 0.5
    pushBeam(
      positions,
      colors,
      [spot.x + Math.cos(angle) * 0.17, BASE_Y, spot.z + Math.sin(angle) * 0.17],
      [spot.x + Math.cos(angle) * 0.075, BASE_Y + spot.stakeHeight, spot.z + Math.sin(angle) * 0.075],
      0.007,
      C.wood,
      4,
      C.endGrain,
    )
  }
  pushRingBand(
    positions,
    colors,
    spot.x,
    spot.z,
    0.085,
    0.097,
    BASE_Y + spot.stakeHeight * 0.86,
    8,
    C.rope,
  )
}

/** 插在坑边的铲子：铲头立着进了土，木柄斜着翘起来、顶上一条横把 */
export function pushSpade(positions: number[], colors: number[], spot: SpadeSpot): void {
  pushSlab(
    positions,
    colors,
    [spot.x, BASE_Y + 0.035, spot.z],
    [0.06, 0.09, 0.012],
    spot.yaw,
    C.stoneDark,
    0.16,
  )
  const tipY = BASE_Y + 0.32
  pushBeam(
    positions,
    colors,
    [spot.x, BASE_Y + 0.07, spot.z],
    [spot.x + 0.02, tipY, spot.z + 0.09],
    0.008,
    C.wood,
    5,
    C.endGrain,
  )
  const at = localFrame(spot.x + 0.02, spot.z + 0.09, spot.yaw + 1.2)
  const [fromX, fromZ] = at(-0.035, 0)
  const [toX, toZ] = at(0.035, 0)
  pushBeam(positions, colors, [fromX, tipY, fromZ], [toX, tipY + 0.012, toZ], 0.009, C.woodDark, 4)
}

/** 院里的泥地斑：`index` 按 `YARD_GROUND` 表 —— 施工动画一块块铺时用 */
export function pushYardDirtPatch(positions: number[], colors: number[], index: number): void {
  const patch = YARD_GROUND[index]
  if (patch === undefined) return
  pushDisc(
    positions,
    colors,
    patch.x,
    patch.z,
    patch.radius,
    10,
    PATCH_Y,
    C.dirt,
    patch.bias,
    patch.seed,
  )
}

/** 床边翻出来的土块：土没拍碎，堆在床沿 */
export function pushTimberClods(positions: number[], colors: number[]): void {
  for (const clod of CLODS) {
    pushPebble(positions, colors, clod.x, clod.z, clod.size, clod.size * 0.7, C.soilDark, PATCH_Y + 0.003)
  }
}

/** 院里散着的一块石头：`index` 按 `PEBBLES` 表 —— 施工动画一块块放时用 */
export function pushTimberPebble(positions: number[], colors: number[], index: number): void {
  const pebble = PEBBLES[index]
  if (pebble === undefined) return
  pushPebble(positions, colors, pebble.x, pebble.z, pebble.size, pebble.size * 0.8, C.stone, PATCH_Y + 0.002)
}

/** 院里的地：家当脚下的土、床边翻出来的土块，边上散几块石头 */
function pushYardGround(positions: number[], colors: number[]): void {
  for (let index = 0; index < YARD_GROUND.length; index++) {
    pushYardDirtPatch(positions, colors, index)
  }
  pushTimberClods(positions, colors)
  for (let index = 0; index < PEBBLES.length; index++) {
    pushTimberPebble(positions, colors, index)
  }
}

/** 院子里那只水桶：定植完要浇的那一桶，摆在案子与定植坑之间 */
export function pushYardBarrel(positions: number[], colors: number[]): void {
  pushBarrel(positions, colors, {
    x: BARREL.x,
    z: BARREL.z,
    radius: BARREL.radius,
    height: BARREL.height,
    top: 'water',
  })
}

/** 院子的软阴影：苗床、案子、苗捆、水桶各一块（树影与主格的影子由各自那套画） */
export const TIMBER_SHADOW = {
  bed: { x: BED.x, z: BED.z, radius: 0.55 },
  bench: { x: BENCH.x, z: BENCH.z, radius: 0.62 },
  bundle: { x: BUNDLE.x, z: BUNDLE.z, radius: 0.42 },
  barrel: { x: BARREL.x, z: BARREL.z, radius: 0.3 },
} as const

export function pushTimberShadow(
  positions: number[],
  options: { readonly bed?: boolean } = {},
): void {
  const { bed = true } = options
  pushSoftShadow(positions, [
    ...(bed ? [TIMBER_SHADOW.bed] : []),
    TIMBER_SHADOW.bench,
    TIMBER_SHADOW.bundle,
    TIMBER_SHADOW.barrel,
  ])
}

/** 院子那格的家当：栏、苗床、拌土的案子、苗捆、水桶、定植坑与铲子 */
function pushTimberYard(positions: number[], colors: number[]): void {
  pushFenceLine(positions, colors, YARD_FENCE)
  pushYardGround(positions, colors)
  pushSeedBed(positions, colors, BED)
  pushPottingBench(positions, colors, BENCH)
  pushSaplingBundle(positions, colors, BUNDLE)
  pushYardBarrel(positions, colors)
  pushPlantingPit(positions, colors, PIT)
  pushSaplingStakes(positions, colors, PIT)
  pushSpade(positions, colors, SPADE)
}

/**
 * 院子那格的早期版本：栏插了五根桩；苗床只是个钉好的空木框；案子搭好了腿与台面，
 * 台面上的家什还没摆；苗捆、水桶、铲子先搬到场边 —— 定植坑还没挖，桩也没插。
 */
export function pushTimberYardSite(positions: number[], colors: number[]): void {
  pushFenceLine(positions, colors, YARD_FENCE, 5)
  pushSeedBed(positions, colors, BED, false)
  pushPottingBench(positions, colors, BENCH, false)
  pushSaplingBundle(positions, colors, BUNDLE)
  pushYardBarrel(positions, colors)
  pushSpade(positions, colors, SPADE)
}

/** 建一座植树伐木场（建成态）：主格那一格原样是伐木场，位置都以主格格心为原点 */
export function buildTimberCampGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushLumberCamp(bodyPositions, bodyColors, TIMBER_TENT)
  pushTimberYard(bodyPositions, bodyColors)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushLumberCampGlow(doorGlowPositions, doorGlowColors, tentSway)

  const shadowPositions: number[] = []
  pushLumberShadow(shadowPositions)
  pushTimberShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'timber-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'timber-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'timber-door-glow'),
    },
    flags: [],
    trees: [...CAMP_TREES, ...YARD_TREES],
  }
}
