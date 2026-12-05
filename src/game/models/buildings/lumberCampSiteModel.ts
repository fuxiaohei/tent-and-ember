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
import { FENCE, LOG_STACK, LUMBER_TENT, SAWMILL, TENT } from '@src/game/models/buildings/lumberCampStyle'
import { pushLumberGoods, pushLumberShadow } from '@src/game/models/buildings/lumberCampModel'
import { pushSawmillRough } from '@src/game/models/parts/sawmillModel'
import type { TentFabric } from '@src/game/models/parts/tentPalette'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'

/**
 * 伐木场那一格的早期版本：帐篷立起骨架、帆布蒙了一半、卷布搁在脚边；
 * 木栏只插了前半段的桩；锯木架只立了一组、原木还躺在地上、板堆只码了底排；
 * 原木垛只码了底排。伐木场与它的两格升级共用这一份。
 */
export function pushLumberCampSite(
  positions: number[],
  colors: number[],
  tent: TentFabric = LUMBER_TENT,
): void {
  pushTentFrame(positions, colors, TENT)
  pushTentCanvas(positions, colors, TENT, tent)
  pushCanvasRoll(positions, colors, TENT, 0.35, tent)
  pushFenceSite(positions, colors, FENCE, 6)
  pushSawmillRough(positions, colors, SAWMILL)
  pushLumberGoods(positions, colors, [LOG_STACK.rows[0]])
}

/** 建一座建造中的伐木场：本体与阴影，位置都以格心为原点 */
export function buildLumberCampSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushLumberCampSite(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushLumberShadow(shadowPositions)

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'lumber-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'lumber-site-shadow'),
  }
}
