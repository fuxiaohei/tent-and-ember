/**
 * 伐木场（建成态）：后方一顶帐篷、左前一片锯木场（锯木架 + 原木 + 框锯 + 板堆）、右前一垛原木，
 * 树桩与石头贴边放，场心留白，木栏绕过左后与右侧，树贴着栏长。
 *
 * 帐篷复用 `tentModel.ts`、木栏复用 `kit/fence.ts` 的围栏；
 * 树不在建筑几何里（走 `treeModel.ts`，会摆、会换季），其余在 `lumberWood.ts` /
 * `sawmillModel.ts` 里照参考图拼。明暗按三角形法线烘进顶点色，不依赖灯光。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。
 *
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import { BASE_Y, GLOW_Y, PATCH_Y, PALETTE } from '@src/game/models/kit/palette'
import { pushBeam, pushDisc, pushLog, pushPebble, pushSlab } from '@src/game/models/kit/primitives'
import { pushFence } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { buildingGeometryOf, localFrame, type Vec3 } from '@src/game/models/kit/geometry'
import { quadSide } from '@src/game/models/kit/light'
import type { FinishedBuilding } from '@src/game/models/types'
import {
  CHIPS,
  FENCE,
  FENCE_TONE,
  GROUND,
  LOG_STACK,
  LUMBER_TENT,
  RAG,
  ROCKS,
  SAWMILL,
  STUMPS,
  TENT,
  TREES,
} from '@src/game/models/buildings/lumberCampStyle'
import { pushLogStack, pushLogStackRow, pushStump } from '@src/game/models/parts/lumberWood'
import {
  pushSawmill,
  sawmillDustSpot,
  sawmillShadowSpots,
} from '@src/game/models/parts/sawmillModel'
import {
  pushTent,
  pushTentGlow,
  tentSwayRanges,
  type TentSway,
} from '@src/game/models/parts/tentModel'
import type { TentFabric } from '@src/game/models/parts/tentPalette'

/** 树桩上插着的斧头：一截木柄、一块楔形斧头，斧刃朝着要劈的那面 */
export function pushAxe(positions: number[], colors: number[], x: number, z: number, top: number): void {
  const yaw = -0.69
  const frame = localFrame(x, z, yaw)
  const at = (u: number, h: number, v = 0): Vec3 => {
    const [px, pz] = frame(u, v)
    return [px, top + h, pz]
  }
  const handle = (t: number) => at(-0.058 + t * 0.226, 0.055 + t * 0.181)
  pushBeam(positions, colors, handle(0), handle(1), 0.019, PALETTE.wood, 6, PALETTE.endGrain)
  pushBeam(positions, colors, handle(0.68), handle(1), 0.023, PALETTE.flag, 6, PALETTE.band)
  pushSlab(positions, colors, at(-0.021, 0.069), [0.086, 0.059, 0.055], yaw, PALETTE.fishDark)
  for (const side of [-1, 1]) {
    const hint: Vec3 = [-side * Math.sin(yaw), 0, side * Math.cos(yaw)]
    const a = at(-0.07, 0.019, side * 0.012)
    const b = at(0.057, 0.019, side * 0.012)
    quadSide(positions, colors, at(-0.064, 0.04, side * 0.027), at(0.022, 0.04, side * 0.027), b, a, PALETTE.fishDark, 1, hint)
    quadSide(positions, colors, a, b, at(0.068, -0.006), at(-0.076, -0.006), PALETTE.snow, 1.3, hint)
    const u = side < 0 ? -0.064 : 0.022
    const edge = side < 0 ? -0.07 : 0.057
    const end: Vec3 = [side * Math.cos(yaw), 0, side * Math.sin(yaw)]
    quadSide(positions, colors, at(u, 0.04, 0.027), at(u, 0.04, -0.027), at(edge, 0.019, -0.012), at(edge, 0.019, 0.012), PALETTE.fishDark, 1, end)
  }
}

/** 斧头桩边劈好的一小垛柴：三根底、两根中、一根顶 —— 都是短柴，不带年轮芯 */
export function pushSplitWood(positions: number[], colors: number[]): void {
  pushLogStack(positions, colors, {
    x: 0.184, z: 0.387, yaw: -1.26, rows: [3, 2, 1], radius: 0.03, length: 0.188,
  })
}

/** 刚锯下来的一截原木：端面朝着镜头，年轮还新 */
export function pushCutLog(positions: number[], colors: number[]): void {
  pushLog(
    positions,
    colors,
    [-0.027, 0.046, 0.644],
    [0.057, 0.046, 0.533],
    0.043,
    7,
    PALETTE.bark,
    true,
  )
}

/** 原木垛的一排：`row` 从落地那排往上数 —— 施工动画一排一排码时用 */
export function pushLumberStackRow(positions: number[], colors: number[], row: number): void {
  pushLogStackRow(positions, colors, LOG_STACK, row)
}

/** 一个树桩：`index` 按 `STUMPS` 表 —— 施工动画分开摆时用 */
export function pushLumberStump(positions: number[], colors: number[], index: number): void {
  const stump = STUMPS[index]
  if (stump === undefined) return
  pushStump(positions, colors, stump.x, stump.z, stump.radius, stump.height)
}

/** 一块石头：`index` 按 `ROCKS` 表 —— 施工动画一块块搬时用 */
export function pushLumberRock(positions: number[], colors: number[], index: number): void {
  const rock = ROCKS[index]
  if (rock === undefined) return
  pushPebble(positions, colors, rock.x, rock.z, rock.radius, rock.radius * 0.8, PALETTE.stone, BASE_Y * 0.6)
}

/** 地上的零头：原木垛、树桩、石头 */
export function pushLumberGoods(
  positions: number[],
  colors: number[],
  stackRows: readonly number[],
): void {
  pushLogStack(positions, colors, { ...LOG_STACK, rows: stackRows })
  for (let index = 0; index < STUMPS.length; index++) pushLumberStump(positions, colors, index)
  for (let index = 0; index < ROCKS.length; index++) pushLumberRock(positions, colors, index)
}

/** 建成态的软阴影：帐篷、锯棚、原木垛各一块（树影由树那套自己画） */
export const LUMBER_SHADOW = {
  tent: { x: TENT.x, z: TENT.z, radius: 0.9 },
  sawmill: sawmillShadowSpots(SAWMILL),
  logStack: { x: LOG_STACK.x, z: LOG_STACK.z, radius: 0.55 },
} as const

/** 场子的软阴影：帐篷、锯棚、原木垛各一块（树影由树那套自己画） */
export function pushLumberShadow(positions: number[]): void {
  pushSoftShadow(positions, [LUMBER_SHADOW.tent, ...LUMBER_SHADOW.sawmill, LUMBER_SHADOW.logStack])
}

/** 院子里的一块泥地斑：`index` 按 `GROUND` 表 —— 施工动画一块块铺时用 */
export function pushYardDirt(positions: number[], colors: number[], index: number): void {
  const patch = GROUND[index]
  if (patch === undefined) return
  pushDisc(
    positions,
    colors,
    patch.x,
    patch.z,
    patch.radius,
    12,
    PATCH_Y + index * 0.0001,
    PALETTE.dirt,
    patch.bias,
    patch.seed,
  )
}

/** 锯末：锯片脚下淌出去的一摊浅色碎末，比土亮一档 */
export function pushSawmillDust(positions: number[], colors: number[]): void {
  const dust = sawmillDustSpot(SAWMILL)
  pushDisc(positions, colors, dust.x, dust.z, 0.15, 9, PATCH_Y + 0.0008, PALETTE.endGrain, 1.02, 4)
  pushDisc(positions, colors, dust.x - 0.07, dust.z + 0.05, 0.09, 7, PATCH_Y + 0.001, PALETTE.endGrain, 0.98, 8)
}

/** 地上的木屑：锯口、桩边散着的几片薄木片 */
export function pushChips(positions: number[], colors: number[]): void {
  for (const [index, chip] of CHIPS.entries()) {
    pushSlab(
      positions,
      colors,
      [chip.x, PATCH_Y + 0.005, chip.z],
      [chip.length, 0.005, chip.width],
      chip.yaw,
      index % 2 === 0 ? PALETTE.endGrain : PALETTE.woodLight,
    )
  }
}

/** 院子里的地：脚下的土、锯口下面那摊锯末、散着的木屑 */
function pushYardGround(positions: number[], colors: number[]): void {
  for (let index = 0; index < GROUND.length; index++) pushYardDirt(positions, colors, index)
  pushSawmillDust(positions, colors)
  pushChips(positions, colors)
}

/** 栏柱上系的一条赤陶布：一块垂下去的布 + 一个翘起来的角，全场就这一点赤陶 */
export function pushFenceRag(positions: number[], colors: number[]): void {
  pushSlab(
    positions,
    colors,
    [RAG.x, BASE_Y + 0.17, RAG.z],
    [0.06, 0.09, 0.006],
    RAG.yaw,
    PALETTE.band,
  )
  pushSlab(
    positions,
    colors,
    [RAG.x + 0.018, BASE_Y + 0.132, RAG.z + 0.012],
    [0.042, 0.055, 0.005],
    RAG.yaw + 0.8,
    PALETTE.band,
    0.35,
  )
}

/**
 * 伐木场那一格除帐篷外的家当：地面、木栏、锯棚、木料、斧头桩、劈好的柴与刚锯下的一截。
 * 升级施工动画里主格保持不动时，直接用这一份当静件。
 */
export function pushLumberCampYard(positions: number[], colors: number[]): void {
  pushYardGround(positions, colors)
  pushFence(positions, colors, FENCE, FENCE_TONE)
  pushFenceRag(positions, colors)
  pushSawmill(positions, colors, SAWMILL)
  pushLumberGoods(positions, colors, LOG_STACK.rows)
  // 干活的零碎只在建成态：斧头插在桩上、劈好的柴码在桩边、刚锯下的一截原木还搁在地上
  const axeStump = STUMPS[1]!
  pushAxe(positions, colors, axeStump.x, axeStump.z, BASE_Y + axeStump.height)
  pushSplitWood(positions, colors)
  pushCutLog(positions, colors)
}

/**
 * 伐木场那一格的家当：帐篷、木栏、锯棚、木料、斧头桩、劈好的柴与刚锯下的一截。
 * 帐篷排在最前 —— 风摆按顶点区间记，后面的件别插到它前面。
 * 伐木场与它的两格升级共用这一份，格子里的摆法一处改两处一起变。
 */
export function pushLumberCamp(
  positions: number[],
  colors: number[],
  tent: TentFabric = LUMBER_TENT,
): TentSway {
  const tentSway = pushTent(positions, colors, TENT, 'forester', tent)
  pushLumberCampYard(positions, colors)
  return tentSway
}

/** 伐木场那一格的门洞暖光 */
export function pushLumberCampGlow(
  positions: number[],
  colors: number[],
  tentSway: TentSway,
): void {
  pushTentGlow(positions, colors, TENT, tentSway, { floorY: GLOW_Y })
}

/** 建一座伐木场（建成态）：位置都以格心为原点 */
export function buildLumberCampGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushLumberCamp(bodyPositions, bodyColors)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushLumberCampGlow(doorGlowPositions, doorGlowColors, tentSway)

  const shadowPositions: number[] = []
  pushLumberShadow(shadowPositions)

  return {
    parts: {
      body: buildingGeometryOf(bodyPositions, bodyColors, 'lumber-body', [
        ...tentSwayRanges(tentSway, TENT),
      ]),
      shadow: buildingGeometryOf(shadowPositions, [], 'lumber-shadow'),
      doorGlow: buildingGeometryOf(doorGlowPositions, doorGlowColors, 'lumber-door-glow'),
    },
    flags: [],
    trees: TREES,
  }
}
