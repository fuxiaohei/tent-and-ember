import type { BuildingParts } from '@src/game/models/types'
import { tradeYardParts } from './tradeYard'
import { MINE_SHADOW as S, pushLeg, pushShaftCurb, pushShaftFloor, pushVein } from './ironMineModel'
import { YARD } from './ironMineStyle'

export function buildIronMineSiteGeometry(): BuildingParts {
  const { p, c, finish } = tradeYardParts(YARD, true)
  pushVein(p, c)
  pushShaftFloor(p, c)
  for (const side of [-1, 1]) {
    pushShaftCurb(p, c, side)
    pushLeg(p, c, side)
  }
  return finish([S.tent, S.vein, S.shaft])
}
