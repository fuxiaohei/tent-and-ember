/**
 * 建造中的石料场：两格同一批位置，每件主体各处在自己的前一道工序 ——
 *
 * 主格照采石场那套：帐篷立起骨架、帆布蒙了一半、卷布搁在脚边；石料只凿出底下一排、
 * 碎石才倒了两堆；木栏插了大半。
 * 隔壁那格刚圈起来：栏插了五根桩；石坑刚开口 —— 只有工作地面与三块围石，台阶还没下挖、
 * 跳板没搭；方石只搬来两块躺在院门旁；劈石台的案子立起来了，锤与楔还没上。
 *
 * 位置与比例全部取自 `stoneYardStyle.ts` / `quarryStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushQuarrySite } from '@src/game/models/buildings/quarrySiteModel'
import { pushQuarryShadow } from '@src/game/models/buildings/quarryModel'
import { STONE_YARD_TENT } from '@src/game/models/buildings/stoneYardStyle'
import {
  pushStoneYardShadow,
  pushStoneYardYardSite,
} from '@src/game/models/buildings/stoneYardModel'

/** 建一座建造中的石料场：本体与阴影两份几何，位置都以主格格心为原点 */
export function buildStoneYardSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushQuarrySite(bodyPositions, bodyColors, STONE_YARD_TENT)
  pushStoneYardYardSite(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushQuarryShadow(shadowPositions, false)
  pushStoneYardShadow(shadowPositions, { stack: false })

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'stone-yard-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'stone-yard-site-shadow'),
  }
}
