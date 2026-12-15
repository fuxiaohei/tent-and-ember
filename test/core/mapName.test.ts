import { describe, expect, it } from 'vitest'
import { MAP_NAME_WORDS, mapNameOf, randomMapName } from '@src/game/core/mapName'
import { DEFAULT_SEED } from '@src/game/core/seed'

describe('地图名字', () => {
  it('词表里没有重复的地名、单个不超过 16 个字符；同一个 seed 每次取到同一个名字', () => {
    expect(new Set(MAP_NAME_WORDS).size).toBe(MAP_NAME_WORDS.length)
    expect(MAP_NAME_WORDS.every((name) => name.length <= 16)).toBe(true)

    for (const seed of [0, 1, 123, 0xffffffff, DEFAULT_SEED]) {
      expect(mapNameOf(seed)).toBe(mapNameOf(seed))
      expect(MAP_NAME_WORDS).toContain(mapNameOf(seed))
    }
  })

  it('随机地名来自词表，且不会连续抽到同一个名字', () => {
    const words: readonly string[] = MAP_NAME_WORDS
    const current = words[0]
    const picks = Array.from({ length: 100 }, () => randomMapName(current))
    expect(picks.every((name) => name !== current && words.includes(name))).toBe(true)
    expect(words.includes(randomMapName())).toBe(true)
  })
})
