import type { BuildingParts } from '@src/game/models/types'
import { tradeYardParts } from './tradeYard'
import { CLAY_PIT_SHADOW as S, pushClayBank, pushClump, pushRackFrame, pushShelf } from './clayPitModel'
import { SHELVES, YARD } from './clayPitStyle'

export function buildClayPitSiteGeometry(): BuildingParts {
  const { p, c, finish } = tradeYardParts(YARD, true)
  pushClayBank(p, c)
  for (let i = 0; i < 3; i++) pushClump(p, c, i)
  pushRackFrame(p, c)
  pushShelf(p, c, SHELVES[0]!)
  return finish([S.tent, S.pile, S.rack])
}
