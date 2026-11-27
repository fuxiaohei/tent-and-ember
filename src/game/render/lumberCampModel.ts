/**
 * 伐木场（建成态）：后方一顶帐篷、左前一片锯木场（锯木架 + 原木 + 框锯 + 板堆）、右前一垛原木，
 * 树桩与石头贴边放，场心留白，木栏绕过左后与右侧，树贴着栏长。
 *
 * 帐篷复用 `tentModel.ts`、木栏复用 `buildingStyle.ts` 的围栏；
 * 树不在建筑几何里（走 `treeModel.ts`，会摆、会换季），其余在 `lumberWood.ts` /
 * `sawmillModel.ts` 里照参考图拼。明暗按三角形法线烘进顶点色，不依赖灯光。
 * 拆成三份几何 —— 本体、阴影、门洞暖光。
 *
 * 全部只产出 `BufferGeometry`，不含材质与场景。
 */
import {
  GLOW_Y,
  buildingGeometryOf,
  pushFence,
  pushSoftShadow,
} from '@src/game/render/buildingStyle'
import type { FinishedBuilding } from '@src/game/render/buildingMount'
import {
  FENCE,
  LOG_STACK,
  ROCKS,
  SAWMILL,
  STUMPS,
  TENT,
  TREES,
} from '@src/game/render/lumberCampStyle'
import { pushLogStack, pushRock, pushStump } from '@src/game/render/lumberWood'
import { pushSawmill, sawmillShadowSpots } from '@src/game/render/sawmillModel'
import { pushTent, pushTentGlow, tentSwayRanges } from '@src/game/render/tentModel'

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
  for (const rock of ROCKS) pushRock(positions, colors, rock.x, rock.z, rock.radius)
}

/** 场子的软阴影：帐篷、锯棚、原木垛各一块（树影由树那套自己画） */
export function pushLumberShadow(positions: number[]): void {
  pushSoftShadow(positions, [
    { x: TENT.x, z: TENT.z, radius: 0.9 },
    ...sawmillShadowSpots(SAWMILL),
    { x: LOG_STACK.x, z: LOG_STACK.z, radius: 0.55 },
  ])
}

/** 建一座伐木场（建成态）：位置都以格心为原点 */
export function buildLumberCampGeometry(): FinishedBuilding {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  const tentSway = pushTent(bodyPositions, bodyColors, TENT, 'work1')
  pushFence(bodyPositions, bodyColors, FENCE)
  pushSawmill(bodyPositions, bodyColors, SAWMILL)
  pushLumberGoods(bodyPositions, bodyColors, LOG_STACK.rows)

  const doorGlowPositions: number[] = []
  const doorGlowColors: number[] = []
  pushTentGlow(doorGlowPositions, doorGlowColors, TENT, tentSway, { floorY: GLOW_Y })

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
