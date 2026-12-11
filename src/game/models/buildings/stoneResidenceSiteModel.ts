/**
 * 建造中的石院居所：两格同一批位置，每件主体各处在自己的前一道工序 ——
 *
 * 主格照居住营地那套：主帐立起骨架、帆布蒙了一半、卷布搁在脚边；小帐只立了骨架。
 * 隔壁那格刚圈起来（石栏插了五根桩）：中帐蒙了半幅帆布、小帐只立骨架；
 * 菜圃翻了土还没种，晾衣绳、长凳、水桶都还没搬来。
 *
 * 位置与比例全部取自 `stoneResidenceStyle.ts` / `residenceStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushResidenceSite } from '@src/game/models/buildings/residenceSiteModel'
import { pushResidenceShadow } from '@src/game/models/buildings/residenceModel'
import { STONE_FENCE } from '@src/game/models/buildings/greatCampStyle'
import { STONE_RESIDENCE_TENT } from '@src/game/models/buildings/stoneResidenceStyle'
import {
  pushStoneResidenceShadow,
  pushStoneResidenceYardSite,
} from '@src/game/models/buildings/stoneResidenceModel'

/** 建一座建造中的石院居所：本体与阴影两份几何，位置都以主格格心为原点 */
export function buildStoneResidenceSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushResidenceSite(bodyPositions, bodyColors, STONE_RESIDENCE_TENT, STONE_FENCE)
  pushStoneResidenceYardSite(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushResidenceShadow(shadowPositions, false, false, false)
  pushStoneResidenceShadow(shadowPositions, { yard: false })

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'stone-residence-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'stone-residence-site-shadow'),
  }
}
