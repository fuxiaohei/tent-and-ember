/** 伐木场工地：半蒙帆布、左段木栏、第一组锯架与底排原木。 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushSawmillRough } from '@src/game/models/parts/sawmillModel'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { FENCE, FENCE_TONE, LOG_STACK, LUMBER_TENT, ROLL_ANGLE, SAWMILL, TENT } from './lumberCampStyle'
import { pushLumberGoods, pushLumberShadow } from './lumberCampModel'

export function buildLumberCampSiteGeometry(): BuildingParts {
  const positions: number[] = []
  const colors: number[] = []
  pushTentFrame(positions, colors, TENT)
  pushTentCanvas(positions, colors, TENT, LUMBER_TENT)
  pushCanvasRoll(positions, colors, TENT, ROLL_ANGLE, LUMBER_TENT)
  pushFenceSite(positions, colors, FENCE, FENCE.sections[0]!.posts, FENCE_TONE)
  pushSawmillRough(positions, colors, SAWMILL)
  pushLumberGoods(positions, colors, [LOG_STACK.rows[0]])
  const shadow: number[] = []
  pushLumberShadow(shadow)
  return {
    body: buildingGeometryOf(positions, colors, 'lumber-site-body', []),
    shadow: buildingGeometryOf(shadow, [], 'lumber-site-shadow'),
  }
}
