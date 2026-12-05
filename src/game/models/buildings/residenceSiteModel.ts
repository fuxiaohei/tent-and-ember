/**
 * 建造中的居住营地：同一块地、同一批位置，两顶帐篷各处在自己的前一道工序上 ——
 * 主帐立起骨架、帆布蒙了一半、卷布搁在脚边；小帐只立了骨架、还没蒙布。
 * 晾衣绳、水桶、长凳这些家当都还没搬来，木栏插了大半。
 *
 * 位置与尺寸全部取自 `residenceStyle.ts`（与建成态共用）；帐篷复用 `tentModel.ts`。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { FENCE, RESIDENCE_TENT, SMALL_TENT, TENT } from '@src/game/models/buildings/residenceStyle'
import { pushResidenceShadow } from '@src/game/models/buildings/residenceModel'

/** 建一座建造中的居住营地：本体与阴影，位置都以格心为原点 */
export function buildResidenceSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, RESIDENCE_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, RESIDENCE_TENT)
  pushTentFrame(bodyPositions, bodyColors, SMALL_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)

  const shadowPositions: number[] = []
  pushResidenceShadow(shadowPositions, false, false, false)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'residence-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'residence-site-shadow'),
  }
}
