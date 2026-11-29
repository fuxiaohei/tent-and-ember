import { describe, expect, it } from 'vitest'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'

describe('村民衣着配方', () => {
  it('同一种子永远同一套行头；换种子真的会换（随机不是摆设）', () => {
    expect(villagerRecipe(7)).toEqual(villagerRecipe(7))

    const looks = Array.from({ length: 24 }, (_, index) => villagerRecipe(index + 1))
    expect(new Set(looks.map((recipe) => JSON.stringify(recipe))).size).toBeGreaterThan(12)
  })
})
