/**
 * 建造中的织坊：棚架立起、帆布蒙了一半、卷布搁在脚边；织机只立了木架、经线与幅布还没上，
 * 案台只立了腿，晒布绳先插了柱，线筐与布匹都还没搬来。木栏插了大半。
 * 位置与比例取自 `loomStyle.ts`（与建成态共用），只产本体与阴影两份几何。
 */
import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  LOOM_ROLL_ANGLE,
  LOOM_SHADOW,
  pushClothLineFrame,
  pushClothTableFrame,
  pushLoomFrame,
} from '@src/game/models/buildings/loomModel'
import { FENCE, LOOM_TENT, TENT } from '@src/game/models/buildings/loomStyle'

/** 建一座建造中的织坊：本体与阴影，位置都以格心为原点 */
export function buildLoomSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, LOOM_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, LOOM_ROLL_ANGLE, LOOM_TENT)
  // 备料从最后一根桩向 +x 铺，施工停在左栏末端。
  pushFenceSite(bodyPositions, bodyColors, FENCE, 10)
  pushLoomFrame(bodyPositions, bodyColors)
  pushClothTableFrame(bodyPositions, bodyColors)
  pushClothLineFrame(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushSoftShadow(shadowPositions, [LOOM_SHADOW.tent, LOOM_SHADOW.loom, LOOM_SHADOW.table, LOOM_SHADOW.line])

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'loom-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'loom-site-shadow'),
  }
}
