/**
 * 建造中的工坊：同一块地、同一批位置，每件主体各处在自己的前一道工序 ——
 *
 * 帐篷立起骨架、帆布蒙了一半、卷布搁在脚边；
 * 灶只砌了石台与后墙、膛是空的，砧还是木墩，工作台只搭了一条腿；
 * 矿石筐先到场，工具架与工具都还没影。木栏插了大半。
 *
 * 位置与比例全部取自 `workshopStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有火、没有暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { FENCE, TENT, WORKSHOP_TENT } from '@src/game/models/buildings/workshopStyle'
import {
  pushWorkshopShadow,
  pushWorkshopSite,
} from '@src/game/models/buildings/workshopModel'

/** 建一座建造中的工坊：本体与阴影，位置都以格心为原点 */
export function buildWorkshopSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, WORKSHOP_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, WORKSHOP_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 3)
  pushWorkshopSite(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushWorkshopShadow(shadowPositions, { rack: false })

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'workshop-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'workshop-site-shadow'),
  }
}
