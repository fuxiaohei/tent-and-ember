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
 * 石坑：踩实的工作地 → 第一圈切面 → 第二圈切面 → 坑底，
 * 一圈比一圈暗、比一圈小，35° 看下去才读得出「挖进去了」。
 */
function pushPit(positions: number[], colors: number[]): void {
  pushDisc(positions, colors, PIT.x, PIT.z, PIT.radius * 0.95, 14, PATCH_Y + 0.0008, C.stone, 0.97, 4)
  pushDisc(positions, colors, PIT.x, PIT.z, PIT.radius * 0.62, 11, PATCH_Y + 0.0016, C.stoneDark, 0.94, 6)
  pushDisc(positions, colors, PIT.x, PIT.z, PIT.radius * 0.34, 9, PATCH_Y + 0.0024, C.stoneDark, 0.86, 8)
  for (const stone of PIT_RIM) pushDebris(positions, colors, stone)
  for (const [index, ledge] of LEDGES.entries()) pushHewnBlock(positions, colors, ledge, index + 3)
}

/** 跳板：一块长木板从坑里斜搭到坑沿，外脚垫一块小撑木 */
function pushRamp(positions: number[], colors: number[]): void {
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

/** 劈石台：一块大平石当案子，案上一把锤、两枚楔，案边两片劈开的薄石 */
function pushSplitStation(positions: number[], colors: number[]): void {
  pushHewnBlock(
    positions,
    colors,
    { x: SPLIT.x, z: SPLIT.z, w: SPLIT.w, h: SPLIT.h, d: SPLIT.d, yaw: SPLIT.yaw, y: 0 },
    7,
  )
  const y = BASE_Y + 0.003 + SPLIT.h
  // 锤：柄斜搭在案上，锤头压着一枚楔子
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
  // 楔子：两片深色铁楔顺缝排开，最后一记还没敲下去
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
  // 劈开的薄石：案边两片，断面朝上
  pushSlab(positions, colors, [SPLIT.x + 0.18, BASE_Y + 0.012, SPLIT.z - 0.14], [0.07, 0.012, 0.05], 0.6, C.stoneCut, 0.35)
  pushSlab(positions, colors, [SPLIT.x - 0.2, BASE_Y + 0.01, SPLIT.z + 0.18], [0.06, 0.01, 0.045], -0.4, C.stone, 0.2)
}

/** 院里的地：坑、劈石台、石料垛各压一块踩实的土，石渣一路撒开 */
function pushStoneYardGround(positions: number[], colors: number[]): void {
  for (const patch of YARD_GROUND) {
    pushDisc(positions, colors, patch.x, patch.z, patch.radius, 10, PATCH_Y, C.dirt, patch.bias, patch.seed)
  }
  for (const spot of DEBRIS) pushDebris(positions, colors, spot)
}

/** 石坑院子那格的家当：栏、地、坑、跳板、石料垛、劈石台 */
function pushStoneYardYard(positions: number[], colors: number[]): void {
  pushFenceLine(positions, colors, YARD_FENCE)
  pushStoneYardGround(positions, colors)
  pushPit(positions, colors)
  pushRamp(positions, colors)
  for (const [index, block] of STACK.entries()) pushHewnBlock(positions, colors, block, index)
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

/** 院子的软阴影：石坑沿、跳板、石料垛、劈石台各一块（树影与主格的影子由各自那套画） */
export function pushStoneYardShadow(
  positions: number[],
  options: { readonly stack?: boolean } = {},
): void {
  const { stack = true } = options
  pushSoftShadow(positions, [
    { x: RAMP.x, z: RAMP.z, radius: 0.3 },
    ...(stack
      ? [
          { x: ANNEX_X - 0.42, z: 0.45, radius: 0.32 },
          { x: SPLIT.x, z: SPLIT.z, radius: 0.3 },
        ]
      : [{ x: SPLIT.x, z: SPLIT.z, radius: 0.3 }]),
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
