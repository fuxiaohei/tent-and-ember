import type { BuildingParts } from '@src/game/models/types'
import { pushFence } from '@src/game/models/kit/fence'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { pushSoftShadow } from '@src/game/models/kit/shadow'
import { pushCanvasRoll, pushTentCanvas, pushTentFrame } from '@src/game/models/parts/tentModel'
import { pushFlagpoleSite } from '@src/game/models/parts/flagModel'
import { pushFireplaceUnlit } from './campModel'
import { MARKET_SHADOW, pushMarketCrate, pushStallFrame, pushStallGround } from './marketModel'
import { FENCE, FENCE_TONE, FIRE, MARKET_TENT, ROLL_ANGLE, ROLL_SPOT, SIGNPOLE, TENT } from './marketStyle'

export function buildMarketSiteGeometry(): BuildingParts {
  const p: number[] = [], c: number[] = [], shadow: number[] = []
  pushTentFrame(p, c, TENT)
  pushTentCanvas(p, c, TENT, MARKET_TENT)
  pushCanvasRoll(p, c, TENT, ROLL_ANGLE, MARKET_TENT)
  pushStallGround(p, c)
  pushStallFrame(p, c)
  pushFlagpoleSite(p, c, SIGNPOLE)
  pushFireplaceUnlit(p, c, FIRE)
  pushFence(p, c, { ...FENCE, sections: FENCE.sections.slice(0, 1) }, FENCE_TONE)
  pushMarketCrate(p, c)
  pushSoftShadow(shadow, [...Object.values(MARKET_SHADOW), { ...ROLL_SPOT, radius: 0.16 }])
  return {
    body: buildingGeometryOf(p, c, 'market-site-body'),
    shadow: buildingGeometryOf(shadow, [], 'market-site-shadow'),
  }
}
