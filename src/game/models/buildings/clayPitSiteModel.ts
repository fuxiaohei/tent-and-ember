/**
 * 建造中的采土场：同一块地、同一批位置，帐篷立在它自己的前一道工序上 ——
 * 骨架立起、帆布蒙了一半、卷布搁在脚边；黏土垛只堆了底下几块，晒泥架的杆还没上泥板，
 * 藤筐先搬来一只，木栏插了大半。
 *
 * 位置与比例全部取自 `clayPitStyle.ts`（与建成态共用）；帐篷复用 `tentModel.ts`。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  BASKETS,
  CLAY_LUMPS,
  CLAY_PIT_TENT,
  CRUMBS,
  FENCE,
  TENT,
} from '@src/game/models/buildings/clayPitStyle'
import {
  pushBasket,
  pushClayLump,
  pushClayPitShadow,
} from '@src/game/models/buildings/clayPitModel'

/** 建一座建造中的采土场：本体与阴影，位置都以格心为原点 */
export function buildClayPitSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, CLAY_PIT_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, CLAY_PIT_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)

  // 黏土垛只堆到底下四块，边上还躺着两块没码上去的，土渣只撒了三粒；藤筐先搬来一只
  CLAY_LUMPS.slice(0, 4).forEach((lump) => pushClayLump(bodyPositions, bodyColors, lump))
  CLAY_LUMPS.slice(5, 7).forEach((lump) => pushClayLump(bodyPositions, bodyColors, lump))
  CRUMBS.slice(0, 3).forEach((crumb) => pushClayLump(bodyPositions, bodyColors, crumb))
  pushBasket(bodyPositions, bodyColors, BASKETS[0]!)

  const shadowPositions: number[] = []
  pushClayPitShadow(shadowPositions, false)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'clay-pit-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'clay-pit-site-shadow'),
  }
}
