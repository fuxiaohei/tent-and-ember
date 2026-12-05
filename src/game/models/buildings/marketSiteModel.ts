/**
 * 建造中的市场：同一块地、同一批位置，主帐骨架立起、帆布蒙了一半、卷布搁在脚边；
 * 货摊刚立完柱、方台与货架，棚还没搭，招牌旗还卷在杆腰，火堆围好石没点着，
 * 木栏插了大半，果箱只搬来一只。位置与比例全部取自 `marketStyle.ts`（与建成态共用）。
 * 只产出两份几何 —— 本体与阴影（没有门洞暖光，夜里这座工地就是全暗的）。
 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import {
  pushCanvasRoll,
  pushTentCanvas,
  pushTentFrame,
} from '@src/game/models/parts/tentModel'
import { pushFlagpoleSite } from '@src/game/models/parts/flagModel'
import { pushFireplaceUnlit } from '@src/game/models/buildings/campModel'
import { pushMarketGoods, pushMarketShadow, pushStall } from '@src/game/models/buildings/marketModel'
import { CRATES, FENCE, FIRE, MARKET_TENT, SIGNPOLE, STALLS, TENT } from '@src/game/models/buildings/marketStyle'

/** 建一座建造中的市场：本体与阴影，位置都以格心为原点 */
export function buildMarketSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, MARKET_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, MARKET_TENT)
  pushStall(bodyPositions, bodyColors, STALLS[0]!, false)
  pushFlagpoleSite(bodyPositions, bodyColors, SIGNPOLE)
  pushFireplaceUnlit(bodyPositions, bodyColors, FIRE)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)
  const goods = { baskets: [], crates: CRATES.slice(0, 1) }
  pushMarketGoods(bodyPositions, bodyColors, goods)

  const shadowPositions: number[] = []
  pushMarketShadow(shadowPositions, goods)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'market-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'market-site-shadow'),
  }
}
