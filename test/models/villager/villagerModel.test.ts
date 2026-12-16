import { describe, expect, it } from 'vitest'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import {
  VILLAGER_COATS,
  VILLAGER_FEET,
  VILLAGER_HAIRS,
  VILLAGER_HATS,
  VILLAGER_PACKS,
} from '@src/game/models/villager/villagerStyle'

describe('村民造型', () => {
  it('所有发型、帽子、上装、鞋和随身件的组合都在每人 500–600 三角面以内', () => {
    const base = villagerRecipe(1)
    const violations = []
    for (const hat of VILLAGER_HATS) {
      for (const hair of VILLAGER_HAIRS) {
        for (const coat of VILLAGER_COATS) {
          for (const foot of VILLAGER_FEET) {
            for (const pack of VILLAGER_PACKS) {
              const outfit = { hat, hair, coat, foot, pack }
              const figure = buildVillagerGeometry({ ...base, ...outfit, hatColor: 0 })
              const count = figure.parts.reduce((sum, part) => sum + part.geometry.getAttribute('position').count / 3, 0)
              if (count < 500 || count > 600) violations.push({ ...outfit, count })
            }
          }
        }
      }
    }
    expect(violations).toEqual([])
  })
})
