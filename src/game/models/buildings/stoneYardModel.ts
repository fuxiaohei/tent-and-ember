/**
 * 石料场（建成态）：主格原样是采石场（构件从 `quarryModel` 借，帐篷换成压深一档的灰），
 * 隔壁那格是一面挖下去的石坑 —— 坑沿一圈围石压边，坑里两圈切面台阶越挖越深，
 * 一块跳板从坑里搭到坑沿；劈石台在北（大平石上搁着锤与楔），凿好的方石码在西边
 * 院门旁等着运走，石渣撒了一路。
 *
 * 院子里的活儿从坑排到垛：坑里凿台阶 → 跳板运出 → 案上劈楔 → 门口码料 ——
 * 从东到西就是采石这一套动作的顺序。
 *
 * 与其它建筑同一套做法：明暗按三角形法线烘进顶点色，不依赖灯光；
 * 树不在建筑几何里（走 `treeModel.ts`，会摆、会换季）。拆成三份几何 —— 本体、阴影、门洞暖光。
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import type { FinishedBuilding } from '@src/game/models/types'
import { tentSwayRanges } from '@src/game/models/parts/tentModel'
import {
  RUBBLE_TONES,
  pushHewnBlock,
  pushQuarry,
  pushQuarryGlow,
  pushQuarryShadow,
} from '@src/game/models/buildings/quarryModel'
import { TENT, TREES as QUARRY_TREES, type RubbleSpot } from '@src/game/models/buildings/quarryStyle'
import { YARD_FENCE } from '@src/game/models/buildings/timberCampStyle'
import {
  ANNEX_X,
  DEBRIS,
  LEDGES,
  PIT,
  PIT_RIM,
  PIT_TREES,
  RAMP,
  SPLIT,
  SPLIT_WEDGES,
  STACK,
  STONE_YARD_TENT,
  YARD_GROUND,
} from '@src/game/models/buildings/stoneYardStyle'

const C = PALETTE

/** 一块石渣：三档灰的圆团，只做剪影 */
function pushDebris(positions: number[], colors: number[], spot: RubbleSpot): void {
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

/**
 * 石坑的一圈：`0` 外圈踩实的工作地、`1` 第一圈切面、`2` 坑底 ——
 * 一圈比一圈暗、比一圈小，35° 看下去才读得出「挖进去了」。
 */
export function pushPitLayer(positions: number[], colors: number[], layer: number): void {
  if (layer === 0) {
    pushDisc(positions, colors, PIT.x, PIT.z, PIT.radius * 0.95, 14, PATCH_Y + 0.0008, C.stone, 0.97, 4)
  } else if (layer === 1) {
    pushDisc(positions, colors, PIT.x, PIT.z, PIT.radius * 0.62, 11, PATCH_Y + 0.0016, C.stoneDark, 0.94, 6)
  } else if (layer === 2) {
    pushDisc(positions, colors, PIT.x, PIT.z, PIT.radius * 0.34, 9, PATCH_Y + 0.0024, C.stoneDark, 0.86, 8)
  }
}

/** 坑沿的一块围石：`index` 按 `PIT_RIM` 表 */
export function pushPitRimStone(positions: number[], colors: number[], index: number): void {
  const stone = PIT_RIM[index]
  if (stone === undefined) return
  pushDebris(positions, colors, stone)
}

/** 嵌在坑壁的一台阶：`index` 按 `LEDGES` 表 */
export function pushPitLedge(positions: number[], colors: number[], index: number): void {
  const ledge = LEDGES[index]
  if (ledge === undefined) return
  pushHewnBlock(positions, colors, ledge, index + 3)
}

/** 石坑：踩实的工作地 → 第一圈切面 → 第二圈切面 → 坑底，坑沿一圈围石压边 */
function pushPit(positions: number[], colors: number[]): void {
  for (let layer = 0; layer < 3; layer++) pushPitLayer(positions, colors, layer)
  for (let index = 0; index < PIT_RIM.length; index++) pushPitRimStone(positions, colors, index)
  for (let index = 0; index < LEDGES.length; index++) pushPitLedge(positions, colors, index)
}

/** 跳板：一块长木板从坑里斜搭到坑沿，外脚垫一块小撑木 */
export function pushRamp(positions: number[], colors: number[]): void {
  pushSlab(
    positions,
    colors,
    [RAMP.x, BASE_Y + 0.05, RAMP.z],
    [RAMP.length, 0.014, RAMP.width],
    RAMP.yaw,
    C.wood,
    RAMP.pitch,
  )
  pushSlab(
    positions,
    colors,
    [RAMP.x - Math.cos(RAMP.yaw) * 0.2, BASE_Y + 0.016, RAMP.z - Math.sin(RAMP.yaw) * 0.2],
    [0.1, 0.02, 0.08],
    RAMP.yaw,
    C.woodDark,
  )
}

/** 劈石台的案石：一块大平石，锤与楔后来才搁上去 */
export function pushSplitBase(positions: number[], colors: number[]): void {
  pushHewnBlock(
    positions,
    colors,
    { x: SPLIT.x, z: SPLIT.z, w: SPLIT.w, h: SPLIT.h, d: SPLIT.d, yaw: SPLIT.yaw, y: 0 },
    7,
  )
}

/** 劈石台上的锤：柄斜搭在案上，锤头压着一枚楔子 */
export function pushSplitHammer(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003 + SPLIT.h
  pushBeam(
    positions,
    colors,
    [SPLIT.x - 0.07, y + 0.01, SPLIT.z + 0.04],
    [SPLIT.x + 0.07, y + 0.05, SPLIT.z + 0.1],
    0.008,
    C.wood,
    5,
    C.endGrain,
  )
  pushSlab(
    positions,
    colors,
    [SPLIT.x + 0.08, y + 0.052, SPLIT.z + 0.105],
    [0.036, 0.03, 0.026],
    0.75,
    C.stoneDark,
    0.35,
  )
}

/** 案上两片深色铁楔：顺缝排开，最后一记还没敲下去 */
export function pushSplitWedges(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.003 + SPLIT.h
  for (const wedge of SPLIT_WEDGES) {
    pushSlab(
      positions,
      colors,
      [wedge.x, y + 0.012, wedge.z],
      [0.028, 0.022, 0.008],
      wedge.yaw,
      C.stoneDark,
      -0.35,
    )
  }
}

/** 案边两片劈开的薄石，断面朝上 */
export function pushSplitSlabs(positions: number[], colors: number[]): void {
  pushSlab(positions, colors, [SPLIT.x + 0.18, BASE_Y + 0.012, SPLIT.z - 0.14], [0.07, 0.012, 0.05], 0.6, C.stoneCut, 0.35)
  pushSlab(positions, colors, [SPLIT.x - 0.2, BASE_Y + 0.01, SPLIT.z + 0.18], [0.06, 0.01, 0.045], -0.4, C.stone, 0.2)
}

/** 劈石台：案石 + 锤 + 两枚楔 + 两片劈开的薄石 */
function pushSplitStation(positions: number[], colors: number[]): void {
  pushSplitBase(positions, colors)
  pushSplitHammer(positions, colors)
  pushSplitWedges(positions, colors)
  pushSplitSlabs(positions, colors)
}

/** 院里的一块泥地斑：`index` 按 `YARD_GROUND` 表 */
export function pushYardGroundPatch(positions: number[], colors: number[], index: number): void {
  const patch = YARD_GROUND[index]
  if (patch === undefined) return
  pushDisc(positions, colors, patch.x, patch.z, patch.radius, 10, PATCH_Y, C.dirt, patch.bias, patch.seed)
}

/** 一粒石渣：`index` 按 `DEBRIS` 表 */
export function pushYardDebris(positions: number[], colors: number[], index: number): void {
  const spot = DEBRIS[index]
  if (spot === undefined) return
  pushDebris(positions, colors, spot)
}

/** 院里的地：坑、劈石台、石料垛各压一块踩实的土，石渣一路撒开 */
function pushStoneYardGround(positions: number[], colors: number[]): void {
  for (let index = 0; index < YARD_GROUND.length; index++) {
    pushYardGroundPatch(positions, colors, index)
  }
  for (let index = 0; index < DEBRIS.length; index++) pushYardDebris(positions, colors, index)
}

/** 院里码好的一块方石：`index` 按 `STACK` 表 */
export function pushStoneYardBlock(positions: number[], colors: number[], index: number): void {
  const block = STACK[index]
  if (block === undefined) return
  pushHewnBlock(positions, colors, block, index)
}

/** 石坑院子那格的家当：栏、地、坑、跳板、石料垛、劈石台 */
function pushStoneYardYard(positions: number[], colors: number[]): void {
  pushFenceLine(positions, colors, YARD_FENCE)
  pushStoneYardGround(positions, colors)
  pushPit(positions, colors)
  pushRamp(positions, colors)
  for (let index = 0; index < STACK.length; index++) pushStoneYardBlock(positions, colors, index)
  pushSplitStation(positions, colors)
}

/**
 * 院子那格的早期版本：栏插了五根桩；石坑刚开口 —— 只有工作地面与三块围石，
 * 台阶还没下挖、跳板没搭；方石只搬来两块躺在院门旁；劈石台的案子立起来了，
 * 锤与楔还没上，石渣只倒了两堆。
 */
export function pushStoneYardYardSite(positions: number[], colors: number[]): void {
  pushFenceLine(positions, colors, YARD_FENCE, 5)
  for (const patch of YARD_GROUND) {
    pushDisc(positions, colors, patch.x, patch.z, patch.radius, 10, PATCH_Y, C.dirt, patch.bias, patch.seed)
  }
  pushDisc(positions, colors, PIT.x, PIT.z, PIT.radius * 0.88, 13, PATCH_Y + 0.0008, C.stone, 0.97, 4)
  PIT_RIM.slice(0, 3).forEach((stone) => pushDebris(positions, colors, stone))
  STACK.slice(0, 2).forEach((block, index) => pushHewnBlock(positions, colors, block, index))
  pushHewnBlock(
    positions,
    colors,
    { x: SPLIT.x, z: SPLIT.z, w: SPLIT.w, h: SPLIT.h, d: SPLIT.d, yaw: SPLIT.yaw, y: 0 },
    7,
  )
  DEBRIS.slice(0, 2).forEach((spot) => pushDebris(positions, colors, spot))
}

/** 院子的软阴影：跳板、石料垛、劈石台各一块（树影与主格的影子由各自那套画） */
export const STONE_YARD_SHADOW = {
  ramp: { x: RAMP.x, z: RAMP.z, radius: 0.3 },
  stack: { x: ANNEX_X - 0.42, z: 0.45, radius: 0.32 },
  split: { x: SPLIT.x, z: SPLIT.z, radius: 0.3 },
} as const

export function pushStoneYardShadow(
  positions: number[],
  options: { readonly stack?: boolean } = {},
): void {
  const { stack = true } = options
  pushSoftShadow(positions, [
    STONE_YARD_SHADOW.ramp,
    ...(stack ? [STONE_YARD_SHADOW.stack, STONE_YARD_SHADOW.split] : [STONE_YARD_SHADOW.split]),
  ])
}

/** 建一座石料场（建成态）：主格那一格原样是采石场，位置都以主格格心为原点 */
export function buildStoneYardGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushQuarry(bodyPositions, bodyColors, STONE_YARD_TENT)
  pushStoneYardYard(bodyPositions, bodyColors)

  const glowPositions: number[] = []
  const glowColors: number[] = []
  pushQuarryGlow(glowPositions, glowColors, tentSway)

  const shadowPositions: number[] = []
  pushQuarryShadow(shadowPositions)
  pushStoneYardShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'stone-yard-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'stone-yard-shadow'),
      doorGlow: buildingGeometryOf(glowPositions, glowColors, 'stone-yard-door-glow'),
    },
    flags: [],
    trees: [...QUARRY_TREES, ...PIT_TREES],
  }
}
