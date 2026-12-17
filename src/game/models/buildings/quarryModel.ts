/**
 * 采石场（建成态）：一顶 `work3` 档干活帐篷 —— 最宽的门洞，石料从这里进出；
 * 右前码着凿好的方石垛、左前一块待劈的岩块（楔子还嵌在缝里）、正前偏左堆着边角碎石。
 *
 * 比例按一格地（`HEX_SIZE = 1`）算：帐篷半径 0.38、高 0.9；
 * 家当按四宫格视线沿轴摆，门前那条 45° 的路留空。
 *
 * 与其它建筑同一套做法：帐篷复用 `tentModel.ts`，木栏复用 `kit/fence.ts` 的围栏，
 * 明暗按三角形法线烘进顶点色，不依赖灯光；树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushPebble, pushPlaneDisc, pushSlab } from '@src/game/models/kit/primitives'
import { wobble } from '@src/game/models/kit/geometry'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import { pushTent, pushTentGlow, tentSwayRanges, type TentSway } from '@src/game/models/parts/tentModel'
import type { TentFabric } from '@src/game/models/parts/tentPalette'
import {
  BLOCKS,
  BOULDER,
  FENCE,
  RUBBLE,
  QUARRY_TENT,
  TENT,
  TREES,
  WEDGES,
  type BlockSpot,
  type RubbleSpot,
} from '@src/game/models/buildings/quarryStyle'

const C = PALETTE

/** 碎石的三档灰：石皮、新凿开的石肉、压深的石根（升级的石坑院子也用它） */
export const RUBBLE_TONES = [C.stone, C.stoneCut, C.stoneDark] as const

/**
 * 一块凿好的方石：六面体 + 顶上压一层更浅的新断面。
 * 每块各自歪一点、深浅错开 —— 块与块之间留的缝才看得出是哪一块到哪一块为止。
 */
export function pushHewnBlock(positions: number[], colors: number[], spot: BlockSpot, index = 0): void {
  const centerY = BASE_Y + 0.003 + spot.y + spot.h / 2
  const dx = (wobble(index, 11) - 0.5) * 0.002
  const dz = (wobble(index, 13) - 0.5) * 0.002
  const yaw = spot.yaw + (wobble(index, 17) - 0.5) * 0.01
  pushSlab(positions, colors, [spot.x + dx, centerY, spot.z + dz], [spot.w, spot.h, spot.d], yaw, C.stone)
  // 每块都压一层浅色顶面：层与层的缝里透出这一线亮色，才看得出是一块块码的
  if (spot.cap === false) return
  pushSlab(
    positions,
    colors,
    [spot.x + dx, centerY + spot.h / 2 + 0.002, spot.z + dz],
    [spot.w * 0.92, 0.006, spot.d * 0.92],
    yaw,
    C.stoneCut,
  )
}

/** 撬棍斜靠在石垛上：一截深色铁杆，杆头压着一块小石垫着 */
export function pushCrowbar(positions: number[], colors: number[]): void {
  pushBeam(
    positions,
    colors,
    [-0.1, BASE_Y + 0.008, 0.38],
    [-0.22, BASE_Y + 0.26, 0.47],
    0.011,
    C.stoneDark,
    6,
    C.stone,
  )
}

/** 待劈的岩块本体：一整块石头 + 顶上两道新裂面 */
export function pushQuarryBoulderRock(positions: number[], colors: number[]): void {
  pushPebble(positions, colors, BOULDER.x, BOULDER.z, BOULDER.radius, BOULDER.height, C.stone, BASE_Y + 0.002)

  // 新裂面：朝镜头的两面凿平了，石肉比石皮浅两档
  const top = BASE_Y + BOULDER.height * 0.72
  pushPlaneDisc(
    positions,
    colors,
    [BOULDER.x + BOULDER.radius * 0.36, top, BOULDER.z + BOULDER.radius * 0.62],
    [0.4, 0.25, 0.88],
    BOULDER.radius * 0.52,
    7,
    C.stoneCut,
  )
  pushPlaneDisc(
    positions,
    colors,
    [BOULDER.x + BOULDER.radius * 0.74, BASE_Y + BOULDER.height * 0.42, BOULDER.z + BOULDER.radius * 0.2],
    [0.9, 0.1, 0.44],
    BOULDER.radius * 0.42,
    6,
    C.stoneCut,
  )
}

/** 岩缝里三枚铁楔：顺着裂缝排开，最后一下还没敲进去 */
export function pushQuarryBoulderWedges(positions: number[], colors: number[]): void {
  for (const wedge of WEDGES) {
    pushSlab(
      positions,
      colors,
      [wedge.x, BASE_Y + BOULDER.height * 0.86, wedge.z],
      [0.028, 0.022, 0.008],
      wedge.yaw,
      C.stoneDark,
      -0.35,
    )
  }
}

/** 搭在岩块上的锤子：柄斜搭、锤头压在裂面边上 */
export function pushQuarryBoulderHammer(positions: number[], colors: number[]): void {
  pushBeam(
    positions,
    colors,
    [BOULDER.x - 0.02, BASE_Y + BOULDER.height * 0.62, BOULDER.z + 0.03],
    [BOULDER.x + 0.12, BASE_Y + BOULDER.height * 0.98, BOULDER.z + 0.12],
    0.008,
    C.wood,
    5,
    C.endGrain,
  )
  pushSlab(
    positions,
    colors,
    [BOULDER.x + 0.13, BASE_Y + BOULDER.height * 0.99, BOULDER.z + 0.13],
    [0.036, 0.03, 0.026],
    0.9,
    C.stoneDark,
    0.35,
  )
}

/** 岩块脚边敲下来的两粒石屑 */
export function pushQuarryBoulderChips(positions: number[], colors: number[]): void {
  pushPebble(
    positions,
    colors,
    BOULDER.x + 0.06,
    BOULDER.z + 0.2,
    0.03,
    0.024,
    C.stoneCut,
    BASE_Y + 0.002,
  )
  pushPebble(
    positions,
    colors,
    BOULDER.x - 0.14,
    BOULDER.z + 0.16,
    0.024,
    0.018,
    C.stoneDark,
    BASE_Y + 0.002,
  )
}

/** 待劈的岩块：一整块石头、两道裂面、三枚楔子、锤子与脚边石屑 */
function pushBoulder(positions: number[], colors: number[]): void {
  pushQuarryBoulderRock(positions, colors)
  pushQuarryBoulderWedges(positions, colors)
  pushQuarryBoulderHammer(positions, colors)
  pushQuarryBoulderChips(positions, colors)
}

/** 一块碎石：三档灰的圆团，只做剪影 */
export function pushRubblePebble(positions: number[], colors: number[], spot: RubbleSpot): void {
  pushPebble(
    positions,
    colors,
    spot.x,
    spot.z,
    spot.radius,
    spot.height,
    RUBBLE_TONES[spot.tone]!,
    BASE_Y + 0.002,
  )
}

/** 碎石堆里夹着的三片裂开薄石片 */
export function pushRubbleSlabs(positions: number[], colors: number[]): void {
  pushSlab(positions, colors, [-0.02, BASE_Y + 0.058, 0.69], [0.07, 0.012, 0.05], 0.6, C.stoneCut, 0.35)
  pushSlab(positions, colors, [0.05, BASE_Y + 0.04, 0.69], [0.06, 0.01, 0.045], -0.4, C.stone, 0.2)
  pushSlab(positions, colors, [-0.12, BASE_Y + 0.032, 0.72], [0.058, 0.009, 0.042], 1.1, C.stoneCut, 0.15)
}

/** 碎石堆：边角料一块块倒在一起，中间夹两块裂开的薄石片 */
export function pushRubble(positions: number[], colors: number[], rubble: readonly RubbleSpot[]): void {
  for (const spot of rubble) pushRubblePebble(positions, colors, spot)
  pushRubbleSlabs(positions, colors)
}

/** 帐篷、石垛、岩块、碎石各自的软阴影（树影由树那套自己画） */
export const QUARRY_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 1 },
  stack: { x: -0.3, z: 0.5, radius: 0.5 },
  boulder: { x: BOULDER.x, z: BOULDER.z, radius: 0.38 },
  rubble: { x: -0.02, z: 0.68, radius: 0.3 },
} as const

export function pushQuarryShadow(positions: number[], boulder = true): void {
  pushSoftShadow(positions, [
    QUARRY_SHADOW.tent,
    QUARRY_SHADOW.stack,
    ...(boulder ? [QUARRY_SHADOW.boulder] : []),
    QUARRY_SHADOW.rubble,
  ])
}

/** 石料、岩块、碎石脚下三片踩实的土：灰石头压在灰石地，靠这圈土才分得开 */
const GROUND_PATCHES = [
  { x: -0.3, z: 0.5, radius: 0.26, sides: 12, seed: 3 },
  { x: BOULDER.x, z: BOULDER.z, radius: 0.22, sides: 10, seed: 5 },
  { x: -0.02, z: 0.68, radius: 0.2, sides: 10, seed: 7 },
] as const

/** 一片踩实的土：`index` 按 `GROUND_PATCHES` 表 —— 施工动画一片片铺时用 */
export function pushQuarryGroundPatch(positions: number[], colors: number[], index: number): void {
  const patch = GROUND_PATCHES[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, patch.sides, PATCH_Y, C.dirt, 1, patch.seed)
}

/** 斜靠在石垛边的石板 */
export function pushQuarrySlab(positions: number[], colors: number[]): void {
  pushSlab(positions, colors, [-0.55, BASE_Y + 0.07, 0.45], [0.16, 0.012, 0.1], 0.95, C.stoneCut, -0.85)
}

/** 采石场那格除帐篷外的家当：木栏、石垛、撬棍、石板、岩块与碎石（升级建筑整体借走） */
export function pushQuarryYard(positions: number[], colors: number[]): void {
  pushFence(positions, colors, FENCE)
  for (let index = 0; index < GROUND_PATCHES.length; index++) {
    pushQuarryGroundPatch(positions, colors, index)
  }
  for (const [index, block] of BLOCKS.entries()) pushHewnBlock(positions, colors, block, index)
  pushCrowbar(positions, colors)
  pushQuarrySlab(positions, colors)
  pushBoulder(positions, colors)
  pushRubble(positions, colors, RUBBLE)
}

/** 采石场那格的家当：帐篷 + 木栏、石垛、岩块与碎石（升级建筑整体借走帐篷之外的部分） */
export function pushQuarry(
  positions: number[],
  colors: number[],
  tent: TentFabric = QUARRY_TENT,
): TentSway {
  const tentSway = pushTent(positions, colors, TENT, 'work3', tent)
  pushQuarryYard(positions, colors)
  return tentSway
}

/** 门洞暖光：跟着帐篷的摆动顶点走 */
export function pushQuarryGlow(positions: number[], colors: number[], tentSway: TentSway): void {
  pushTentGlow(positions, colors, TENT, tentSway, { floorY: GLOW_Y })
}

/** 建一座采石场（建成态）：位置都以格心为原点 */
export function buildQuarryGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushQuarry(bodyPositions, bodyColors)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushQuarryGlow(glowPositions, glowColors, tentSway)

  const shadowPositions: number[] = []
  pushQuarryShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'quarry-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'quarry-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'quarry-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
