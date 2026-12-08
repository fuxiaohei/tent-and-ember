import { describe, expect, it } from 'vitest'
import { fnv1a } from '@src/game/core/random'
import { DEFAULT_SEED, parseSeed, parseTerrain, resolveSeed } from '@src/game/core/seed'

describe('地图种子', () => {
  it('数字原样回绕、文字走 FNV-1a、空值用默认种子', () => {
    expect(parseSeed(null)).toBeNull()
    expect(parseSeed(undefined)).toBeNull()
    expect(parseSeed('')).toBeNull()

    expect(parseSeed('0')).toBe(0)
    expect(parseSeed('123')).toBe(123)
    expect(parseSeed('-1')).toBe(0xffffffff)
    expect(parseSeed('cove')).toBe(fnv1a('cove'))

    expect(resolveSeed(null)).toBe(DEFAULT_SEED)
    expect(resolveSeed('0')).toBe(0)
  })
})

describe('地形档参数', () => {
  it('只认四档；不传 / 不认识返回 null', () => {
    expect(parseTerrain('standard')).toBe('standard')
    expect(parseTerrain('forest')).toBe('forest')
    expect(parseTerrain('lake')).toBe('lake')
    expect(parseTerrain('stone')).toBe('stone')
    expect(parseTerrain('bogus')).toBeNull()
    expect(parseTerrain('')).toBeNull()
    expect(parseTerrain(null)).toBeNull()
    expect(parseTerrain(undefined)).toBeNull()
  })
})
