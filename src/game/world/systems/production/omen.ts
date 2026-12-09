/**
 * 当前季生效的年景：不属当季是 `null`。
 */
import { calendarAt } from '@src/game/core/gameTime'
import { omenOf, omenSeasonOf, type Omen } from '@src/game/core/omen'

export function activeOmenOf(seed: number, seconds: number): Omen | null {
  const cal = calendarAt(seconds)
  const omen = omenOf(seed, cal.year)
  return omenSeasonOf(omen) === cal.season ? omen : null
}
