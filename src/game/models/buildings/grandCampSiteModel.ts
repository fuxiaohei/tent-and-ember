/**
 * 建造中的大营：两格同一批桩位，每件主体各处在自己的前一道工序。
 *
 * 与营地同一套说法 —— **不是加一堆施工道具**，而是同一批主体的早期版本：
 * 主帐立起了骨架、帆布蒙了一半；附属帐只立了骨架、布还没蒙；
 * 两条折线栏各插了大半、横杆还没上齐；火堆的石头围好了、柴码在圈里但没点；
 * 旗杆立好了、旗还卷着；图腾柱桩立齐了、骨头还没挂；货摊的柱与果筐先到，棚板还没上。
 * 干草堆、石火塘是搬来就位的家当，两种状态里都有。
 *
 * 位置、比例、配色全部取自 `grandCampStyle.ts` 与 `campStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有火焰、没有光池、没有门洞暖光，
 * 夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFireplaceUnlit, pushFireRing } from '@src/game/models/buildings/campModel'
import { CAMP_TENT, FIRE, FLAGPOLE, TENT, TOTEM } from '@src/game/models/buildings/campStyle'
import {
  BACK_FENCE,
  FRONT_FENCE,
  HAY,
  HEARTH2,
  STALL,
  STUB_FENCE,
  TENT2,
} from '@src/game/models/buildings/grandCampStyle'
import {
  pushGrandCampShadow,
  pushHayStack,
  pushStallFrame,
} from '@src/game/models/buildings/grandCampModel'
import { pushFlagpoleSite } from '@src/game/models/parts/flagModel'
import { pushTotemRough } from '@src/game/models/parts/totemModel'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'

/** 建一座建造中的大营：本体与阴影两份几何，位置都以主格格心为原点 */
export function buildGrandCampSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, CAMP_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, CAMP_TENT)
  // 附属帐：骨架立好了，布还没蒙
  pushTentFrame(bodyPositions, bodyColors, TENT2)
  pushCanvasRoll(bodyPositions, bodyColors, TENT2, 0.2, CAMP_TENT)
  pushFenceLine(bodyPositions, bodyColors, BACK_FENCE, 6)
  pushFenceLine(bodyPositions, bodyColors, FRONT_FENCE, 4)
  pushFenceLine(bodyPositions, bodyColors, STUB_FENCE, 2)
  pushFireplaceUnlit(bodyPositions, bodyColors, FIRE)
  pushFlagpoleSite(bodyPositions, bodyColors, FLAGPOLE)
  pushTotemRough(bodyPositions, bodyColors, TOTEM)
  pushHayStack(bodyPositions, bodyColors, HAY)
  pushStallFrame(bodyPositions, bodyColors, STALL)
  pushFireRing(bodyPositions, bodyColors, HEARTH2)

  const shadowPositions: number[] = []
  pushGrandCampShadow(shadowPositions)

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'grand-camp-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'grand-camp-site-shadow'),
  }
}
