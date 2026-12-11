/**
 * 建造中的砖窑：同一块地、同一批位置，每件主体各处在自己的前一道工序 ——
 *
 * 帐篷立起骨架、帆布蒙了一半、卷布搁在脚边（缩到最小一档的那个尺寸）；
 * 窑身只起到一半、箍带只有一道，窑口还没砌立砖、膛是空的；
 * 砖坯只晾了一排、柴只搬来两根，泥堆与水桶先到场。木栏插了大半。
 *
 * 位置与比例全部取自 `brickKilnStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有火、没有烟、没有暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { BRICK_KILN_TENT, FENCE, TENT } from '@src/game/models/buildings/brickKilnStyle'
import {
  pushBrickKilnShadow,
  pushBrickKilnSite,
} from '@src/game/models/buildings/brickKilnModel'

/** 建一座建造中的砖窑：本体与阴影，位置都以格心为原点 */
export function buildBrickKilnSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, BRICK_KILN_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, BRICK_KILN_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)
  pushBrickKilnSite(bodyPositions, bodyColors)

  const shadowPositions: number[] = []
  pushBrickKilnShadow(shadowPositions, { stacks: false })

  return {
    body: // 建造态还没挂门帘，柔度全 0：留着属性，好跟建成态共用同一份风摆材质
    buildingGeometryOf(bodyPositions, bodyColors, 'brick-kiln-site-body', []),
    shadow: buildingGeometryOf(shadowPositions, [], 'brick-kiln-site-shadow'),
  }
}
