/**
 * 建造中的牧场：棚架立起、帆布蒙了一半、卷布搁在脚边；羊栏插了大半，
 * 剪毛台只立了腿，草垛只码了底下一层，水槽先抬到场边，羊毛捆还没搬来。
 * 位置与比例取自 `ranchStyle.ts`（与建成态共用），只产本体与阴影两份几何。
 */
import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  RANCH_ROLL_ANGLE,
  RANCH_SHADOW,
  pushHayLayer,
  pushRanchTrough,
  pushShearingBenchFrame,
} from '@src/game/models/buildings/ranchModel'
import { FENCE, RANCH_TENT, TENT } from '@src/game/models/buildings/ranchStyle'

/** 建一座建造中的牧场：本体与阴影，位置都以格心为原点 */
export function buildRanchSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, RANCH_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, RANCH_ROLL_ANGLE, RANCH_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 9)
  pushShearingBenchFrame(bodyPositions, bodyColors)
  pushHayLayer(bodyPositions, bodyColors, 0)
  pushRanchTrough(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [RANCH_SHADOW.tent, RANCH_SHADOW.haystack, RANCH_SHADOW.bench, RANCH_SHADOW.trough])

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'ranch-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'ranch-site-shadow'),
  }
}
