/**
 * 建造中的采矿场：同一块地、同一批位置，帐篷立在它自己的前一道工序上 ——
 * 骨架立起、帆布蒙了一半、卷布搁在脚边；铁矿石垛只堆了底下几块，木矿架的腿
 * 立好、顶梁刚上、吊绳和矿桶还没挂，藤筐先搬来一只，木栏插了大半。
 *
 * 位置与比例全部取自 `ironMineStyle.ts`（与建成态共用）；帐篷复用 `tentModel.ts`。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  BASKET,
  CRUMBS,
  FENCE,
  IRON_MINE_TENT,
  ORE_LUMPS,
  TENT,
} from '@src/game/models/buildings/ironMineStyle'
import {
  pushIronMineShadow,
  pushOreBasket,
  pushOreLump,
} from '@src/game/models/buildings/ironMineModel'

/** 建一座建造中的采矿场：本体与阴影，位置都以格心为原点 */
export function buildIronMineSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, IRON_MINE_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, IRON_MINE_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)

  // 矿石垛只堆到底下四块，边上还躺着两块没码上去的，矿渣只撒了三粒；藤筐先搬来一只
  ORE_LUMPS.slice(0, 4).forEach((lump) => pushOreLump(bodyPositions, bodyColors, lump))
  ORE_LUMPS.slice(5, 7).forEach((lump) => pushOreLump(bodyPositions, bodyColors, lump))
  CRUMBS.slice(0, 3).forEach((crumb) => pushOreLump(bodyPositions, bodyColors, crumb))
  pushOreBasket(bodyPositions, bodyColors, BASKET)

  const shadowPositions: number[] = []
  pushIronMineShadow(shadowPositions, false)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'iron-mine-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'iron-mine-site-shadow'),
  }
}
