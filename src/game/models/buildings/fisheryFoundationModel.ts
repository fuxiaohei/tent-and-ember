/**
 * 渔场的地基：先把木台架起来 —— 木桩从水里撑住，台面铺上去、边缘压条收口，
 * 梯子搭在台子一侧。帐篷、护栏与家当要到「建造中」才出现。
 *
 * 位置与尺寸全部取自 `fisheryStyle.ts`（与后两态共用）。台子压在水上的那圈暗色就是它的阴影，
 * 另给一份空阴影几何 —— 与 `BuildingParts` 的接口对齐。
 *
 * 只产出两份几何 —— 本体与阴影。
 */
import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  DECK_LIFT,
  pushDeck,
  pushLadder,
  pushPilings,
  pushWaterShadow,
} from '@src/game/models/buildings/fisheryModel'

/** 建一座渔场的地基：木桩把木台架在水上，位置都以格心为原点 */
export function buildFisheryFoundationGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushWaterShadow(bodyPositions, bodyColors)
  pushPilings(bodyPositions, bodyColors)
  pushLadder(bodyPositions, bodyColors)
  const deckStart = bodyPositions.length / 3
  pushDeck(bodyPositions, bodyColors)
  // 台面抬到墩子上（与后两态同一个高度）
  for (let index = deckStart * 3 + 1; index < bodyPositions.length; index += 3) {
    bodyPositions[index]! += DECK_LIFT
  }

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'fishery-foundation-body'),
    shadow: buildingGeometryOf([], [], 'fishery-foundation-shadow'),
  }
}
