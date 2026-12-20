import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFenceLinePost } from '@src/game/models/kit/fence'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { STONE_FENCE } from './greatCampStyle'
import { YARD_FENCE } from './timberCampStyle'
import { buildExtensionLayout, shadowGeometryOf } from './buildSkeletonKit'
import { MID_TENT, ROLL_ANGLE_MID, SMALL_TENT, STONE_RESIDENCE_TENT, YARD_GROUND } from './stoneResidenceStyle'
import { pushPlotFrame, pushPlotSoil, pushStoneResidenceGroundPatch, STONE_RESIDENCE_SHADOW as S } from './stoneResidenceModel'

export function buildStoneResidenceFoundation(): BuildingParts {
  return buildExtensionLayout('stone-residence', [YARD_FENCE])
}

/** 旧院由居所成品提供，工地只画扩建格。 */
export function buildStoneResidenceSiteGeometry(): BuildingParts {
  const p: number[] = [], c: number[] = []
  for (let i = 0; i < 5; i++) pushFenceLinePost(p, c, YARD_FENCE, i, STONE_FENCE)
  YARD_GROUND.forEach((_, i) => pushStoneResidenceGroundPatch(p, c, i))
  pushTentFrame(p, c, MID_TENT)
  pushTentCanvas(p, c, MID_TENT, STONE_RESIDENCE_TENT)
  pushCanvasRoll(p, c, MID_TENT, ROLL_ANGLE_MID, STONE_RESIDENCE_TENT)
  pushTentFrame(p, c, SMALL_TENT)
  pushPlotFrame(p, c)
  pushPlotSoil(p, c)
  return {
    body: buildingGeometryOf(p, c, 'stone-residence-site-body', []),
    shadow: shadowGeometryOf('stone-residence-site-shadow', [S.mid, S.small, S.plot]),
  }
}
