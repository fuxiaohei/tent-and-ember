/**
 * 建造中的渔场：木台在地基那一档就铺好了（见 `fisheryFoundationModel.ts`），
 * 这一档立起帐篷骨架、帆布蒙了一半、卷布落在台面上；护栏插了大半，
 * 晾网架还没立、鱼箱只搬来一只。
 *
 * 位置与尺寸全部取自 `fisheryStyle.ts`（与建成态共用）；帐篷复用 `tentModel.ts`。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { BOXES, FISHERY_TENT, RAIL, TENT } from '@src/game/models/buildings/fisheryStyle'
import {
  DECK_LIFT,
  pushDeck,
  pushFishBox,
  pushFisheryShadow,
  pushLadder,
  pushPilings,
  pushWaterShadow,
} from '@src/game/models/buildings/fisheryModel'

/** 建一座建造中的渔场：本体与阴影，位置都以格心为原点 */
export function buildFisherySiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushWaterShadow(bodyPositions, bodyColors)
  pushPilings(bodyPositions, bodyColors)
  pushLadder(bodyPositions, bodyColors)
  const deckStart = bodyPositions.length / 3
  pushDeck(bodyPositions, bodyColors)
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, FISHERY_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, FISHERY_TENT)
  pushFenceSite(bodyPositions, bodyColors, RAIL, 5)
  pushFishBox(bodyPositions, bodyColors, BOXES[0]!)
  // 台子与台上的东西一起抬到墩子上（与建成态同一个高度）
  for (let index = deckStart * 3 + 1; index < bodyPositions.length; index += 3) {
    bodyPositions[index]! += DECK_LIFT
  }

  const shadowPositions: number[] = []
  pushFisheryShadow(shadowPositions, { net: false, boxes: false })

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'fishery-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'fishery-site-shadow'),
  }
}
