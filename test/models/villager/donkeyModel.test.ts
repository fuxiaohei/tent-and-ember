import { describe, expect, it } from 'vitest'
import { buildDonkeyGeometry, donkeyRecipe } from '@src/game/models/villager/donkeyModel'
import type { DonkeyLoad } from '@src/game/models/villager/donkeyLoad'

describe('驮驴造型', () => {
  it('每头驴（含货）的三角面都在 700–900 的预算内（三种货搭配拉平）', () => {
    const loads = new Set<DonkeyLoad>()
    const counts = Array.from({ length: 30 }, (_, index) => {
      const recipe = donkeyRecipe(index + 1)
      loads.add(recipe.load)
      return buildDonkeyGeometry(recipe).parts.reduce(
        (sum, part) => sum + part.geometry.getAttribute('position').count / 3,
        0,
      )
    })
    // 三十个种子里三种货都得出现，预算才是三档拉平出来的
    expect(loads.size).toBe(3)
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(700)
    expect(Math.max(...counts)).toBeLessThanOrEqual(900)
  })
})
