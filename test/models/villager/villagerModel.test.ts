import { describe, expect, it } from 'vitest'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'

describe('村民造型', () => {
  it('每个人的三角面都在 500–600 的预算内（各种行头组合拉平）', () => {
    const counts = Array.from({ length: 40 }, (_, index) => {
      const figure = buildVillagerGeometry(villagerRecipe(index + 1))
      return figure.parts.reduce(
        (sum, part) => sum + part.geometry.getAttribute('position').count / 3,
        0,
      )
    })
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(500)
    expect(Math.max(...counts)).toBeLessThanOrEqual(600)
  })
})
