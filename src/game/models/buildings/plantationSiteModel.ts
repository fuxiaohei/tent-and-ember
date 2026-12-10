/**
 * 建造中的种植园：同一块地、同一批位置，帐篷立在它自己的前一道工序上 ——
 * 骨架立起、帆布蒙了一半、卷布搁在脚边；育苗架只搭好四条腿和底下一块板，
 * 晾架只立起两根柱，水槽先抬到场边，藤筐还没搬来，木栏插了大半。
 *
 * 位置与比例全部取自 `plantationStyle.ts`（与建成态共用）；帐篷复用 `tentModel.ts`。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { FENCE, PLANTATION_TENT, TENT } from '@src/game/models/buildings/plantationStyle'
import {
  pushDryingRack,
  pushPlantationShadow,
  pushSeedlingBench,
  pushTrough,
} from '@src/game/models/buildings/plantationModel'

/** 建一座建造中的种植园：本体与阴影，位置都以格心为原点 */
export function buildPlantationSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, PLANTATION_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, PLANTATION_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)
  pushSeedlingBench(bodyPositions, bodyColors, false)
  pushDryingRack(bodyPositions, bodyColors, false)
  pushTrough(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushPlantationShadow(shadowPositions, { baskets: false })

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'plantation-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'plantation-site-shadow'),
  }
}
