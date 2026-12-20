import type { BuildingParts } from '@src/game/models/types'
import { pushLogStackRow } from '@src/game/models/parts/lumberWood'
import { tradeYardParts } from './tradeYard'
import { BRICK_KILN_SHADOW as S, pushKilnCourse, pushKilnMouth, pushRawRow, pushTray } from './brickKilnModel'
import { LOGS, RAW_ROWS, YARD } from './brickKilnStyle'

export function buildBrickKilnSiteGeometry(): BuildingParts {
  const { p, c, finish } = tradeYardParts(YARD, true)
  pushKilnCourse(p, c, 0)
  pushKilnCourse(p, c, 1)
  pushKilnMouth(p, c)
  pushTray(p, c)
  pushRawRow(p, c, RAW_ROWS[0]!)
  pushLogStackRow(p, c, LOGS, 0)
  return finish([S.tent, S.kiln, S.tray, S.logs])
}
