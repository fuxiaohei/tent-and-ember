/**
 * 建造中的木材厂：同一块地、同一批位置，主帐骨架立起、帆布蒙了一半、卷布搁在脚边；
 * 锯木台只立了台面没装锯片，原木堆只码了底排，木牌只有桩没上横木，
 * 板堆只码了底排，树桩只冒了一个，木栏插了大半。
 * 位置与比例全部取自 `sawmillStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  pushCanvasRoll,
  pushTentCanvas,
  pushTentFrame,
} from '@src/game/models/parts/tentModel'
import { pushLogStack, pushPlankStack, pushStump } from '@src/game/models/parts/lumberWood'
import {
  pushLogSign,
  pushSawTable,
  pushSawmillShadow,
} from '@src/game/models/buildings/sawmillModel'
import {
  FENCE,
  LOG_SIGN,
  LOG_STACK,
  PLANK_STACK,
  SAW_TABLE,
  SAWMILL_TENT,
  STUMPS,
  TENT,
} from '@src/game/models/buildings/sawmillStyle'

/** 建一座建造中的木材厂：本体与阴影，位置都以格心为原点 */
export function buildSawmillSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, SAWMILL_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, SAWMILL_TENT)
  pushSawTable(bodyPositions, bodyColors, SAW_TABLE, false)
  pushLogStack(bodyPositions, bodyColors, { ...LOG_STACK, rows: LOG_STACK.rows.slice(0, 1) })
  pushLogSign(bodyPositions, bodyColors, LOG_SIGN, false)
  pushPlankStack(bodyPositions, bodyColors, { ...PLANK_STACK, layers: 2 })
  const stump = STUMPS[0]!
  pushStump(bodyPositions, bodyColors, stump.x, stump.z, stump.radius, stump.height)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)

  const shadowPositions: number[] = []
  pushSawmillShadow(shadowPositions, { stumps: STUMPS.slice(0, 1), looseLog: false })

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'sawmill-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'sawmill-site-shadow'),
  }
}
