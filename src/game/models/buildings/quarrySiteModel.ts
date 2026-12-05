/**
 * 建造中的采石场：同一块地、同一批位置，帐篷立在它自己的前一道工序上 ——
 * 骨架立起、帆布蒙了一半、卷布搁在脚边；石料只凿出底下一排，碎石才倒了两堆，木栏插了大半。
 *
 * 位置与比例全部取自 `quarryStyle.ts`（与建成态共用）；帐篷复用 `tentModel.ts`。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { BLOCKS, FENCE, QUARRY_TENT, RUBBLE, TENT } from '@src/game/models/buildings/quarryStyle'
import {
  pushHewnBlock,
  pushQuarryShadow,
  pushRubble,
} from '@src/game/models/buildings/quarryModel'

/** 建一座建造中的采石场：本体与阴影，位置都以格心为原点 */
export function buildQuarrySiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, QUARRY_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, QUARRY_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)

  // 石料只凿好底下一排，边上还躺着两块没码上去的
  BLOCKS.filter((spot) => spot.y === 0).forEach((block, index) => {
    pushHewnBlock(bodyPositions, bodyColors, block, index)
  })
  pushRubble(bodyPositions, bodyColors, RUBBLE.slice(0, 3))

  const shadowPositions: number[] = []
  pushQuarryShadow(shadowPositions, false)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'quarry-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'quarry-site-shadow'),
  }
}
