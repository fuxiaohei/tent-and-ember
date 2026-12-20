/** 大营扩建的静态工地：主院保持建成，施工件只画新栏与附属院。 */
import type { BuildingParts } from '@src/game/models/types'
import { pushFenceLine, pushFenceLinePost, fenceLinePosts } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentFrame } from '@src/game/models/parts/tentModel'
import { pushFireRing } from './campModel'
import { buildExtensionLayout } from './buildSkeletonKit'
import { BASE_FENCE_TONE } from './campStyle'
import { ANNEX_FABRIC, BACK_FENCE, FRONT_FENCE, HEARTH2, ROLL_ANGLE, STUB_FENCE, TENT2 } from './grandCampStyle'
import { pushAnnexShadow, pushHayStack, pushStallFrame } from './grandCampModel'

/** 等人到岗时主院由骨架保留，东侧只放线。 */
export function buildGrandCampFoundation(): BuildingParts {
  return buildExtensionLayout('grand-camp', [
    { ...BACK_FENCE, points: BACK_FENCE.points.slice(2) },
    { ...FRONT_FENCE, points: FRONT_FENCE.points.slice(1) },
    STUB_FENCE,
  ])
}

export function buildGrandCampSiteGeometry(): BuildingParts {
  const positions: number[] = []
  const colors: number[] = []
  pushTentFrame(positions, colors, TENT2)
  pushCanvasRoll(positions, colors, TENT2, ROLL_ANGLE, ANNEX_FABRIC)
  pushFenceLine(positions, colors, BACK_FENCE, Infinity, BASE_FENCE_TONE)
  for (const line of [FRONT_FENCE, STUB_FENCE]) {
    fenceLinePosts(line).forEach((_, i) => pushFenceLinePost(positions, colors, line, i, BASE_FENCE_TONE))
  }
  pushHayStack(positions, colors)
  pushStallFrame(positions, colors)
  pushFireRing(positions, colors, HEARTH2)
  const shadows: number[] = []
  pushAnnexShadow(shadows)
  return {
    body: buildingGeometryOf(positions, colors, 'grand-camp-site-body', []),
    shadow: buildingGeometryOf(shadows, [], 'grand-camp-site-shadow'),
  }
}
