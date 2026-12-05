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
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import type { FinishedBuilding } from '@src/game/models/types'
import {
  CHIPS,
  FENCE,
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
import { pushLogStack, pushStump } from '@src/game/models/parts/lumberWood'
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
function pushAxe(positions: number[], colors: number[], x: number, z: number, top: number): void {
  pushBeam(
    positions,
    colors,
    [x - 0.02, top - 0.01, z + 0.02],
    [x + 0.11, top + 0.11, z - 0.06],
    0.008,
    PALETTE.wood,
    5,
    PALETTE.endGrain,
  )
  pushSlab(
    positions,
    colors,
    [x + 0.12, top + 0.11, z - 0.07],
    [0.05, 0.036, 0.012],
    0.55,
    PALETTE.stoneDark,
    0.3,
  )
}

/** 斧头桩边劈好的一小垛柴：三根底、两根中、一根顶 —— 都是短柴，不带年轮芯 */
function pushSplitWood(positions: number[], colors: number[]): void {
  const y = BASE_Y + 0.022
  const rows: readonly { readonly z: number; readonly lift: number; readonly count: number }[] = [
    { z: 0.42, lift: 0, count: 3 },
    { z: 0.445, lift: 0.036, count: 2 },
    { z: 0.47, lift: 0.072, count: 1 },
  ]
  for (const row of rows) {
    const spread = row.count > 1 ? 0.05 : 0
    for (let index = 0; index < row.count; index++) {
      const z = row.z + (index - (row.count - 1) / 2) * spread
      pushLog(
        positions,
        colors,
        [0.21, y + row.lift, z],
        [0.39, y + row.lift, z],
        0.02,
        7,
        index % 2 === 0 ? PALETTE.bark : PALETTE.wood,
        false,
      )
    }
  }
}

/** 刚锯下来的一截原木：端面朝着镜头，年轮还新 */
function pushCutLog(positions: number[], colors: number[]): void {
  pushLog(
    positions,
    colors,
    [-0.02, BASE_Y + 0.03, 0.64],
    [0.06, BASE_Y + 0.03, 0.58],
    0.028,
    7,
    PALETTE.bark,
    true,
  )
}

/** 地上的零头：原木垛、树桩、石头 */
export function pushLumberGoods(
  positions: number[],
  colors: number[],
  stackRows: readonly number[],
): void {
  pushLogStack(positions, colors, {
    x: LOG_STACK.x,
    z: LOG_STACK.z,
    yaw: LOG_STACK.yaw,
    rows: stackRows,
    length: LOG_STACK.length,
    radius: LOG_STACK.radius,
  })
  for (const stump of STUMPS) pushStump(positions, colors, stump.x, stump.z, stump.radius, stump.height)
  for (const rock of ROCKS) {
    pushPebble(positions, colors, rock.x, rock.z, rock.radius, rock.radius * 0.8, PALETTE.stone, BASE_Y * 0.6)
  }
}

/** 场子的软阴影：帐篷、锯棚、原木垛各一块（树影由树那套自己画） */
export function pushLumberShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 0.9 },
    ...sawmillShadowSpots(SAWMILL),
    { x: LOG_STACK.x, z: LOG_STACK.z, radius: 0.55 },
  ])
}

/** 院子里的地：脚下的土、锯口下面那摊锯末、散着的木屑 */
function pushYardGround(positions: number[], colors: number[]): void {
  for (const patch of GROUND) {
    pushDisc(
      positions,
      colors,
      patch.x,
      patch.z,
      patch.radius,
      12,
      PATCH_Y,
      PALETTE.dirt,
      patch.bias,
      patch.seed,
    )
  }
  // 锯末：锯片脚下淌出去的一摊浅色碎末，比土亮一档
  const dust = sawmillDustSpot(SAWMILL)
  pushDisc(positions, colors, dust.x, dust.z, 0.15, 9, PATCH_Y + 0.0008, PALETTE.endGrain, 1.02, 4)
  pushDisc(positions, colors, dust.x - 0.07, dust.z + 0.05, 0.09, 7, PATCH_Y + 0.0008, PALETTE.endGrain, 0.98, 8)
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

/** 栏柱上系的一条赤陶布：一块垂下去的布 + 一个翘起来的角，全场就这一点赤陶 */
function pushFenceRag(positions: number[], colors: number[]): void {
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
 * 伐木场那一格的家当：帐篷、木栏、锯棚、木料、斧头桩、劈好的柴与刚锯下的一截。
 * 帐篷排在最前 —— 风摆按顶点区间记，后面的件别插到它前面。
 * 伐木场与它的两格升级共用这一份，格子里的摆法一处改两处一起变。
 */
export function pushLumberCamp(
  positions: number[],
  colors: number[],
  tent: TentFabric = LUMBER_TENT,
): TentSway {
  const tentSway = pushTent(positions, colors, TENT, 'work1', tent)
  pushYardGround(positions, colors)
  pushFence(positions, colors, FENCE)
  pushFenceRag(positions, colors)
  pushSawmill(positions, colors, SAWMILL)
  pushLumberGoods(positions, colors, LOG_STACK.rows)
  // 干活的零碎只在建成态：斧头插在桩上、劈好的柴码在桩边、刚锯下的一截原木还搁在地上
  const axeStump = STUMPS[1]!
  pushAxe(positions, colors, axeStump.x, axeStump.z, BASE_Y + axeStump.height)
  pushSplitWood(positions, colors)
  pushCutLog(positions, colors)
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
