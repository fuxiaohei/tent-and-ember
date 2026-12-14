/**
 * 建造中的酒馆：同一块地、同一批位置，主帐骨架立起、帆布蒙了一半、卷布搁在脚边；
 * 招牌杆立齐、牌还斜靠在杆脚，酒桶只搬来立着的那只、酒坛先到场，桌凳还没来，
 * 木栏插了大半。位置与比例全部取自 `tavernStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushBarrel } from '@src/game/models/kit/primitives'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { TENT_FABRIC } from '@src/game/models/parts/tentPalette'
import {
  pushAFrameSign,
  pushSign,
  pushTavernDirt,
  pushTavernShadow,
  pushWineJar,
} from '@src/game/models/buildings/tavernModel'
import { A_FRAME, BARREL, FENCE, JAR, SIGN, TENT } from '@src/game/models/buildings/tavernStyle'

/** 建一座建造中的酒馆：本体与阴影，位置都以格心为原点 */
export function buildTavernSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, TENT_FABRIC)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, TENT_FABRIC)
  pushBarrel(bodyPositions, bodyColors, BARREL)
  pushWineJar(bodyPositions, bodyColors, JAR)
  pushSign(bodyPositions, bodyColors, SIGN, false)
  pushAFrameSign(bodyPositions, bodyColors, A_FRAME, false)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)

  const siteItems = { lying: false, table: false, sign: true, jar: true }
  pushTavernDirt(bodyPositions, bodyColors, siteItems)

  const shadowPositions: number[] = []
  pushTavernShadow(shadowPositions, siteItems)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'tavern-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'tavern-site-shadow'),
  }
}
