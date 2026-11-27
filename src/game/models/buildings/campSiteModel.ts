/**
 * 建造中的营地：同一块地上、同一批桩位，几件主体各处在自己的前一道工序。
 *
 * 建造中**不是加一堆施工道具**，而是同一批主体的早期版本 ——
 * 帐篷立起了骨架、帆布蒙了一半；木栏插了一半、横杆还没上齐；
 * 火堆的石头围好了、柴码在圈里但没点；旗杆立好了、旗还卷着；
 * 图腾柱桩立齐了、压脚石围好了，骨头还没挂。
 * 三角形同样花在主体上（地基、环杆、支杆、桩、围石、柴、卷旗），
 * 不因为"还在建"就把模型做糙 —— 精细度与建成态同一量级。
 *
 * 位置、比例、配色全部取自 `campStyle.ts`（与建成态共用）：
 * 帐篷居中偏后、图腾柱在正右、火堆在正前、旗杆在左前，两段木栏半径 0.78，
 * 插桩插的就是建成态那 8 个桩位里的连续一段（左段插满了、右段才起了头）。
 *
 * 与树 / 石头同一套做法：明暗按三角形法线做一次假光照烘进顶点色，不依赖灯光。
 * 只产出两份几何 —— 本体与阴影（没有火焰、没有光池、没有门洞暖光，
 * 夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { PALETTE } from '@src/game/models/kit/palette'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { FIRE, FENCE, FLAGPOLE, TENT, TOTEM } from '@src/game/models/buildings/campStyle'
import { pushCampShadow, pushFireplaceUnlit } from '@src/game/models/buildings/campModel'
import { pushFlagpoleSite } from '@src/game/models/parts/flagModel'
import { pushTotemRough } from '@src/game/models/parts/totemModel'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'

const C = PALETTE

/** 建一座建造中的营地：本体与阴影两份几何，位置都以格心为原点 */
export function buildCampSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)
  pushFireplaceUnlit(bodyPositions, bodyColors, FIRE)
  pushFlagpoleSite(bodyPositions, bodyColors, FLAGPOLE)
  pushTotemRough(bodyPositions, bodyColors, TOTEM)

  const shadowPositions: number[] = []
  pushCampShadow(shadowPositions)

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'camp-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'camp-site-shadow'),
  }
}
