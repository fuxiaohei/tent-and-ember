import type { BuildingParts } from '@src/game/models/types'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushFenceLinePost } from '@src/game/models/kit/fence'
import { buildExtensionLayout, shadowGeometryOf } from './buildSkeletonKit'
import { FENCE_TONE } from './quarryStyle'
import { pushHewnBlock } from './quarryModel'
import { YARD_FENCE } from './timberCampStyle'
import { BLOCKS, YARD_GROUND } from './stoneYardStyle'
import { LEG_SHADOWS, YARD_SHADOW, pushGantryLeg, pushPitLayer, pushSplitBase, pushYardPatch } from './stoneYardModel'

export function buildStoneYardFoundation(): BuildingParts {
  return buildExtensionLayout('stone-yard', [YARD_FENCE])
}

/** 旧院由 existing 挂上，新院刚立好一对脚架。 */
export function buildStoneYardSiteGeometry(): BuildingParts {
  const p: number[] = [], c: number[] = []
  for (let i = 0; i < 5; i++) pushFenceLinePost(p, c, YARD_FENCE, i, FENCE_TONE)
  YARD_GROUND.forEach((_, i) => pushYardPatch(p, c, i))
  for (let layer = 0; layer < 3; layer++) pushPitLayer(p, c, layer)
  for (const side of [-1, 1]) pushGantryLeg(p, c, side)
  pushSplitBase(p, c)
  BLOCKS.slice(0, 2).forEach((block, i) => pushHewnBlock(p, c, block, i))
  return {
    body: buildingGeometryOf(p, c, 'stone-yard-site-body', []),
    shadow: shadowGeometryOf('stone-yard-site-shadow', [YARD_SHADOW.split, YARD_SHADOW.stack, ...LEG_SHADOWS]),
  }
}
