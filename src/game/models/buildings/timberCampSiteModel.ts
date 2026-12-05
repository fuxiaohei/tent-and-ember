/**
 * 建造中的植树伐木场：两格同一批位置，每件主体各处在自己的前一道工序 ——
 *
 * 主格照伐木场那套：帐篷立起骨架、帆布蒙了一半、卷布搁在脚边；木栏插了前半段；
 * 锯木架只立了一组、原木还躺在地上、板堆只码了底排；原木垛只码了底排。
 * 隔壁那格刚圈起来：栏插了五根桩；苗床只是个钉好的空木框，土还没填；
 * 案子搭好了腿与台面、台面上的家什还没摆；苗捆、水桶、铲子先搬到场边，定植坑还没挖。
 *
 * 位置与比例全部取自 `timberCampStyle.ts` / `lumberCampStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有火焰、没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushLumberCampSite } from '@src/game/models/buildings/lumberCampSiteModel'
import { pushLumberShadow } from '@src/game/models/buildings/lumberCampModel'
import { TIMBER_TENT } from '@src/game/models/buildings/timberCampStyle'
import {
  pushTimberShadow,
  pushTimberYardSite,
} from '@src/game/models/buildings/timberCampModel'

/** 建一座建造中的植树伐木场：本体与阴影两份几何，位置都以主格格心为原点 */
export function buildTimberCampSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushLumberCampSite(bodyPositions, bodyColors, TIMBER_TENT)
  pushTimberYardSite(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushLumberShadow(shadowPositions)
  pushTimberShadow(shadowPositions, { bed: false })

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'timber-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'timber-site-shadow'),
  }
}
