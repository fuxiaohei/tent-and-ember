import type { BuildingParts } from '@src/game/models/types'
import { pushFence } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { shadowGeometryOf } from './buildSkeletonKit'
import { BLOCKS, FENCE, FENCE_TONE, PATCHES, QUARRY_TENT, ROLL_ANGLE, ROLL_SPOT, TENT } from './quarryStyle'
import { QUARRY_SHADOW as S, pushBoulder, pushHewnBlock, pushQuarryPatch } from './quarryModel'

export function buildQuarrySiteGeometry(): BuildingParts {
  const p: number[] = [], c: number[] = []
  pushTentFrame(p, c, TENT)
  pushTentCanvas(p, c, TENT, QUARRY_TENT)
  pushCanvasRoll(p, c, TENT, ROLL_ANGLE, QUARRY_TENT)
  pushFence(p, c, { ...FENCE, sections: FENCE.sections.slice(0, 1) }, FENCE_TONE)
  PATCHES.forEach((_, i) => pushQuarryPatch(p, c, i))
  pushBoulder(p, c)
  BLOCKS.filter(block => block.y === 0).forEach((block, i) => pushHewnBlock(p, c, block, i))
  return {
    body: buildingGeometryOf(p, c, 'quarry-site-body', []),
    shadow: shadowGeometryOf('quarry-site-shadow', [S.tent, S.boulder, S.stack, { ...ROLL_SPOT, radius: 0.16 }]),
  }
}
