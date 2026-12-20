import type { BuildingParts } from '@src/game/models/types'
import { tradeYardParts } from './tradeYard'
import { WORKSHOP_SHADOW as S, pushBenchLeg, pushBenchTop, pushForgeBack, pushHearth, pushStump } from './workshopModel'
import { YARD } from './workshopStyle'

export function buildWorkshopSiteGeometry(): BuildingParts {
  const { p, c, finish } = tradeYardParts(YARD, true)
  pushHearth(p, c)
  pushForgeBack(p, c)
  pushStump(p, c)
  for (const side of [-1, 1]) pushBenchLeg(p, c, side)
  pushBenchTop(p, c)
  return finish([S.tent, S.forge, S.anvil, S.bench])
}
