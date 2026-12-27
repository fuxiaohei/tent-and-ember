import { describe, expect, it } from 'vitest'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { villagerSwatch } from '@src/game/models/villager/villagerSwatch'

describe('头像色板', () => {
  it('帽子跟着行头走：bare 没有帽色、其余有 —— 头像不该给光头画帽子', () => {
    // 一批种子要真的把两个分支都走到，不然断言是空转
    const looks = Array.from({ length: 40 }, (_, index) => villagerSwatch(index * 7919 + 13))
    expect(looks.some((look) => look.hatColor === null)).toBe(true)
    expect(looks.some((look) => look.hatColor !== null)).toBe(true)
    for (const [index, look] of looks.entries()) {
      const seed = index * 7919 + 13
      expect(look.hatColor === null).toBe(villagerRecipe(seed).hat === 'bare')
    }
  })
})
