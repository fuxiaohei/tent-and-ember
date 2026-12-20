/** 三格施工静态：主帐与左侧小帐半蒙，中帐只有骨架，门廊与羊首先立柱。 */
import type { BuildingParts } from '@src/game/models/types'
import { fenceLinePosts, pushFenceLine, pushFenceLinePost } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFlagpoleSite } from '@src/game/models/parts/flagModel'
import { pushTotemRough } from '@src/game/models/parts/totemModel'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import {
  BACK_FENCE, FLAGPOLE, SOUTH_FENCE, STONE_FENCE, STUB_EAST_FENCE, STUB_WEST_FENCE,
  TOTEM, SITE_TENTS,
} from './greatCampStyle'
import { pushGreatCampShadow, pushPorchPosts, pushYards } from './greatCampModel'
import { buildExtensionLayout } from './buildSkeletonKit'

export function buildGreatCampFoundation(): BuildingParts {
  return buildExtensionLayout('great-camp', [{ ...SOUTH_FENCE, points: SOUTH_FENCE.points.slice(1) }])
}

export function buildGreatCampSiteGeometry(): BuildingParts {
  const positions: number[] = []
  const colors: number[] = []
  for (const { shape, angle, fabric, id } of SITE_TENTS) {
    pushTentFrame(positions, colors, shape)
    if (id !== 'yard') pushTentCanvas(positions, colors, shape, fabric)
    pushCanvasRoll(positions, colors, shape, angle, fabric)
  }
  pushPorchPosts(positions, colors)
  pushFenceLine(positions, colors, BACK_FENCE, Infinity, STONE_FENCE)
  for (const line of [SOUTH_FENCE, STUB_EAST_FENCE, STUB_WEST_FENCE]) {
    fenceLinePosts(line).forEach((_, i) => pushFenceLinePost(positions, colors, line, i, STONE_FENCE))
  }
  pushFlagpoleSite(positions, colors, FLAGPOLE)
  pushTotemRough(positions, colors, TOTEM)
  pushYards(positions, colors)
  const shadow: number[] = []
  pushGreatCampShadow(shadow, true)
  return {
    body: buildingGeometryOf(positions, colors, 'great-camp-site-body', []),
    shadow: buildingGeometryOf(shadow, [], 'great-camp-site-shadow'),
  }
}
