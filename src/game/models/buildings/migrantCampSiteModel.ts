/**
 * 建造中的迁移者营地：同一块地上、同一批桩位，几件主体各处在自己的前一道工序。
 *
 * 与建造中的营地（`campSiteModel.ts`）同一套做法：不是加一堆施工道具，
 * 而是同一批主体的早期版本 —— 帐篷立起了骨架、帆布蒙了一半；
 * 木栏插了两根桩、横杆还没上齐；火堆的石头围好了、柴码在圈里但没点；
 * 旗杆立好了、旗还卷着；路标桩立好了、指路板还平放在脚下没钉。
 * 三角形同样花在主体上，精细度与建成态同一量级。
 *
 * 位置、比例、配色全部取自 `migrantCampStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有火焰、没有光池、没有门洞暖光，
 * 夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  FENCE,
  FIRE,
  FLAGPOLE,
  MIGRANT_TENT,
  SIGNPOST,
  TENT,
} from '@src/game/models/buildings/migrantCampStyle'
import {
  pushFireplaceUnlit,
} from '@src/game/models/buildings/campModel'
import {
  pushMigrantCampShadow,
  pushSignpostRough,
} from '@src/game/models/buildings/migrantCampModel'
import { pushFlagpoleSite } from '@src/game/models/parts/flagModel'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'

/** 建一座建造中的迁移者营地：本体与阴影两份几何，位置都以格心为原点 */
export function buildMigrantCampSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, MIGRANT_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, MIGRANT_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 2)
  pushFireplaceUnlit(bodyPositions, bodyColors, FIRE)
  pushFlagpoleSite(bodyPositions, bodyColors, FLAGPOLE)
  pushSignpostRough(bodyPositions, bodyColors, SIGNPOST)

  const shadowPositions: number[] = []
  pushMigrantCampShadow(shadowPositions)

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
      buildingGeometryOf(bodyPositions, bodyColors, 'migrant-camp-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'migrant-camp-site-shadow'),
  }
}
