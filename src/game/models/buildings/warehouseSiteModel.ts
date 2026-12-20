import type { BuildingParts } from '@src/game/models/types'
import { pushFence } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { BARRELS, CRATES, FENCE, FENCE_TONE, ROLL_ANGLE, ROLL_SPOT, TENT, WAREHOUSE_TENT } from './warehouseStyle'
import {
  goodsShadow, pushCargoCrate, pushCargoHoistArm, pushCargoHoistPost, pushPallet,
  pushWarehouseBarrel, WAREHOUSE_SHADOW,
} from './warehouseModel'

export function buildWarehouseSiteGeometry(): BuildingParts {
  const p: number[] = [], c: number[] = [], shadow: number[] = []
  pushTentFrame(p, c, TENT)
  pushTentCanvas(p, c, TENT, WAREHOUSE_TENT)
  pushCanvasRoll(p, c, TENT, ROLL_ANGLE, WAREHOUSE_TENT)
  pushFence(p, c, { ...FENCE, sections: FENCE.sections.slice(0, 1) }, FENCE_TONE)
  pushPallet(p, c)
  for (const crate of CRATES.slice(0, 2)) pushCargoCrate(p, c, crate)
  pushWarehouseBarrel(p, c, BARRELS[0])
  pushCargoHoistPost(p, c)
  pushCargoHoistArm(p, c)
  pushSoftShadow(shadow, [...Object.values(WAREHOUSE_SHADOW), goodsShadow(BARRELS[0]), { ...ROLL_SPOT, radius: 0.16 }])
  return {
    body: buildingGeometryOf(p, c, 'warehouse-site-body'),
    shadow: buildingGeometryOf(shadow, [], 'warehouse-site-shadow'),
  }
}
