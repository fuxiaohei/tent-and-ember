/** 扩建时主格保留完整伐木场，这里只画新院。 */
import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { buildExtensionLayout } from './buildSkeletonKit'
import { pushTimberShadow, pushTimberYardSite } from './timberCampModel'
import { YARD_FENCE } from './timberCampStyle'

export function buildTimberCampFoundation(): BuildingParts {
  return buildExtensionLayout('timber-camp', [YARD_FENCE])
}

export function buildTimberCampSiteGeometry(): BuildingParts {
  const positions: number[] = []
  const colors: number[] = []
  pushTimberYardSite(positions, colors)
  const shadow: number[] = []
  pushTimberShadow(shadow)
  return {
    body: buildingGeometryOf(positions, colors, 'timber-site-body', []),
    shadow: buildingGeometryOf(shadow, [], 'timber-site-shadow'),
  }
}
