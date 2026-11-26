import { describe, expect, it } from 'vitest'
import { fnv1a } from '@src/game/core/random'
import { DEFAULT_SEED, parseSeed, resolveSeed } from '@src/game/core/seed'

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
