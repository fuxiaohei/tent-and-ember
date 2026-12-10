/**
 * 建造中的仓库：同一块地、同一批位置，帐篷立在它自己的前一道工序上 ——
 * 骨架立起、帆布蒙了一半、卷布搁在脚边；货只搬来两箱一桶，吊臂只立起柱和臂、货还没吊上，
 * 木栏插了大半。
 *
 * 位置与比例全部取自 `warehouseStyle.ts`（与建成态共用）；帐篷复用 `tentModel.ts`。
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
import { BARRELS, CRATES, FENCE, TENT, WAREHOUSE_TENT } from '@src/game/models/buildings/warehouseStyle'
import {
  pushCargoHoist,
  pushWarehouseGoods,
  pushWarehouseShadow,
} from '@src/game/models/buildings/warehouseModel'

/** 建一座建造中的仓库：本体与阴影，位置都以格心为原点 */
export function buildWarehouseSiteGeometry(): BuildingParts {
  const bodyPositions: number[] = []
  const bodyColors: number[] = []
  pushTentFrame(bodyPositions, bodyColors, TENT)
  pushTentCanvas(bodyPositions, bodyColors, TENT, WAREHOUSE_TENT)
  pushCanvasRoll(bodyPositions, bodyColors, TENT, 0.35, WAREHOUSE_TENT)
  pushFenceSite(bodyPositions, bodyColors, FENCE, 5)
  const goods = {
    crates: CRATES.slice(0, 2),
    barrels: BARRELS.slice(0, 1),
    sacks: [],
  }
  pushWarehouseGoods(bodyPositions, bodyColors, goods)
  pushCargoHoist(bodyPositions, bodyColors, false)

  const shadowPositions: number[] = []
  pushWarehouseShadow(shadowPositions, goods)

  return {
    body: buildingGeometryOf(bodyPositions, bodyColors, 'warehouse-site-body'),
    shadow: buildingGeometryOf(shadowPositions, [], 'warehouse-site-shadow'),
  }
}
