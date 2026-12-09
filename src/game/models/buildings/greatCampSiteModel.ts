/**
 * 建造中的大帐：三格同一批桩位，每件主体各处在自己的前一道工序。
 *
 * 与营地同一套说法 —— **不是加一堆施工道具**，而是同一批主体的早期版本：
 * 主帐立起了骨架、帆布蒙了一半；帐院的中帐只立了骨架、布还没蒙，一顶小圆帐
 * 半蒙着，另一顶还没开工；门廊只有两根柱、棚板还没上；晾衣绳先立桩拉绳、布没挂；
 * 折线栏各插了大半、横杆还没上齐；大篝火的围石与柴垛先码好（点火是落成的事）；
 * 旗杆立好了、旗还卷着；图腾柱桩立齐了、骨头还没挂。坐木、鼓、晒肉架、长凳、
 * 水桶、院心石塘、踏石路是搬来就位的家当，两种状态里都有；门前景塘是未点的石塘。
 *
 * 位置、比例、配色全部取自 `greatCampStyle.ts` 与 `campStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有火焰、没有光池、没有门洞暖光，
 * 夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceLine } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFireRing, pushFireplaceUnlit } from '@src/game/models/buildings/campModel'
import { CAMP_TENT, TOTEM } from '@src/game/models/buildings/campStyle'
import {
  BACK_FENCE,
  FLAGPOLE,
  FIRE_BUCKET,
  HEARTH,
  HEARTH_LOGS,
  PORCH,
  SOUTH_FENCE,
  STONE_FENCE,
  STONE_TONE,
  STUB_EAST_FENCE,
  STUB_WEST_FENCE,
  STUMPS,
  TENT,
  WOOD_PILE,
  YARD_HEARTH,
  YARD_MINIS,
  YARD_TENT,
} from '@src/game/models/buildings/greatCampStyle'
import {
  pushBench,
  pushBonfire,
  pushBucket,
  pushClothesline,
  pushDrum,
  pushGreatCampShadow,
  pushLogPile,
  pushRack,
  pushStones,
  pushStump,
} from '@src/game/models/buildings/greatCampModel'
import { pushFlagpoleSite } from '@src/game/models/parts/flagModel'
import { pushTotemRough } from '@src/game/models/parts/totemModel'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { pushBeam } from '@src/game/models/kit/primitives'
import { BASE_Y } from '@src/game/models/kit/palette'

/** 建一座建造中的大帐：本体与阴影两份几何，位置都以主格格心为原点 */
export function buildGreatCampSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, CAMP_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.3, CAMP_TENT)
  // 帐院：中帐只立了骨架，一顶小圆帐半蒙着，另一顶还没开工
  pushTentFrame(bodyPositions, bodyColors, YARD_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, YARD_TENT, 0.2, CAMP_TENT)
  pushTentFrame(bodyPositions, bodyColors, YARD_MINIS[0]!)
  pushTentCanvas(bodyPositions, bodyColors, YARD_MINIS[0]!, CAMP_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, YARD_MINIS[0]!, 0.1, CAMP_TENT)
  // 门廊：只有两根撑杆，棚布还没撑
  for (const side of [-1, 1]) {
    const x = PORCH.x + side * PORCH.postX
    pushBeam(
      bodyPositions,
      bodyColors,
      [x, BASE_Y * 0.6, PORCH.z],
      [x, BASE_Y + PORCH.height, PORCH.z],
      0.034,
      STONE_TONE.dark,
      6,
      STONE_TONE.top,
    )
  }
  pushFenceLine(bodyPositions, bodyColors, BACK_FENCE, 4, STONE_FENCE)
  pushFenceLine(bodyPositions, bodyColors, SOUTH_FENCE, 5, STONE_FENCE)
  pushFenceLine(bodyPositions, bodyColors, STUB_EAST_FENCE, 2, STONE_FENCE)
  pushFenceLine(bodyPositions, bodyColors, STUB_WEST_FENCE, 2, STONE_FENCE)
  pushFireplaceUnlit(bodyPositions, bodyColors, HEARTH)
  pushLogPile(bodyPositions, bodyColors, HEARTH_LOGS.x, HEARTH_LOGS.z, HEARTH_LOGS.yaw)
  pushFlagpoleSite(bodyPositions, bodyColors, FLAGPOLE)
  pushTotemRough(bodyPositions, bodyColors, TOTEM)
  pushBonfire(bodyPositions, bodyColors)
  for (const stump of STUMPS) pushStump(bodyPositions, bodyColors, stump)
  pushDrum(bodyPositions, bodyColors)
  pushRack(bodyPositions, bodyColors)
  pushLogPile(bodyPositions, bodyColors, WOOD_PILE.x, WOOD_PILE.z, WOOD_PILE.yaw)
  pushBucket(bodyPositions, bodyColors, FIRE_BUCKET)
  // 晾衣绳先立桩拉绳，布还没挂
  pushClothesline(bodyPositions, bodyColors, false)
  pushBench(bodyPositions, bodyColors)
  pushBucket(bodyPositions, bodyColors)
  // 帐院院心的小石塘与踏石路是搬来就位的家当，两种状态里都有
  pushFireRing(bodyPositions, bodyColors, YARD_HEARTH)
  pushLogPile(bodyPositions, bodyColors, YARD_HEARTH.x - 0.3, YARD_HEARTH.z + 0.16, 0.6)
  pushStones(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushGreatCampShadow(shadowPositions)

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
      buildingGeometryOf(bodyPositions, bodyColors, 'great-camp-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'great-camp-site-shadow'),
  }
}
