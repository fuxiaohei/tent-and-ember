import type { BuildingParts } from '@src/game/models/types'
import { pushFence } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { pushLogStackRow, pushPlankStack, pushStump } from '@src/game/models/parts/lumberWood'
import { FENCE_TONE } from './lumberCampStyle'
import { pushLogSignPost, pushSawTableBase, SAWMILL_SHADOW as S, STUMP_SHADOWS } from './sawmillModel'
import { FENCE, LOG_STACK, PLANK_STACK, ROLL_ANGLE, ROLL_SPOT, SAWMILL_TENT, STUMPS, TENT } from './sawmillStyle'

export function buildSawmillSiteGeometry(): BuildingParts {
  const p: number[] = [], c: number[] = [], shadow: number[] = []
  pushTentFrame(p, c, TENT)
  pushTentCanvas(p, c, TENT, SAWMILL_TENT)
  pushCanvasRoll(p, c, TENT, ROLL_ANGLE, SAWMILL_TENT)
  pushSawTableBase(p, c)
  pushLogStackRow(p, c, LOG_STACK, 0)
  pushLogSignPost(p, c)
  pushPlankStack(p, c, { ...PLANK_STACK, layers: 2 })
  const stump = STUMPS[0]
  pushStump(p, c, stump.x, stump.z, stump.radius, stump.height)
  pushFence(p, c, { ...FENCE, sections: FENCE.sections.slice(0, 1) }, FENCE_TONE)
  pushSoftShadow(shadow, [S.tent, S.table, S.logStack, S.sign, S.plankStack, STUMP_SHADOWS[0]!, { ...ROLL_SPOT, radius: 0.16 }])
  return {
    body: buildingGeometryOf(p, c, 'sawmill-site-body'),
    shadow: buildingGeometryOf(shadow, [], 'sawmill-site-shadow'),
  }
}
