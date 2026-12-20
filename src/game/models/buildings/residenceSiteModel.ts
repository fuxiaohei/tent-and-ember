import type { BuildingParts } from '@src/game/models/types'
import { pushFenceSite } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { FENCE, FENCE_TONE, RESIDENCE_TENT, ROLL_ANGLE_MAIN, SMALL_TENT, TENT } from './residenceStyle'
import { RESIDENCE_SHADOW as S } from './residenceModel'
import { shadowGeometryOf } from './buildSkeletonKit'

export function buildResidenceSiteGeometry(): BuildingParts {
  const p: number[] = [], c: number[] = []
  pushTentFrame(p, c, TENT)
  pushTentCanvas(p, c, TENT, RESIDENCE_TENT)
  pushCanvasRoll(p, c, TENT, ROLL_ANGLE_MAIN, RESIDENCE_TENT)
  pushTentFrame(p, c, SMALL_TENT)
  pushFenceSite(p, c, FENCE, FENCE.sections[0]!.posts, FENCE_TONE)
  return {
    body: buildingGeometryOf(p, c, 'residence-site-body', []),
    shadow: shadowGeometryOf('residence-site-shadow', [S.tent, S.smallTent]),
  }
}
