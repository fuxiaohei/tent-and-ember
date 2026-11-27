/**
 * 建造中的伐木场：同一块地上、同一批位置，几件主体各处在自己的前一道工序。
 *
 * 帐篷立起骨架、帆布蒙了一半、卷布搁在脚边（帐篷复用 `tentModel.ts`）；
 * 木栏只插了前半段的桩；锯木架只立了一组、原木还躺在地上、板堆只码了底排；
 * 原木垛只码了底排，树桩与石头与建成态同位。
 *
 * 只产出两份几何 —— 本体与阴影（没有火、没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { FENCE, LOG_STACK, SAWMILL, TENT } from '@src/game/models/buildings/lumberCampStyle'
import { pushLumberGoods, pushLumberShadow } from '@src/game/models/buildings/lumberCampModel'
import { pushSawmillRough } from '@src/game/models/parts/sawmillModel'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'

/** 建一座建造中的伐木场：本体与阴影，位置都以格心为原点 */
export function buildLumberCampSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 6)
  pushSawmillRough(bodyPositions, bodyColors, SAWMILL)
  pushLumberGoods(bodyPositions, bodyColors, [LOG_STACK.rows[0]])

  const shadowPositions: number[] = []
  pushLumberShadow(shadowPositions)

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'lumber-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'lumber-site-shadow'),
  }
}
