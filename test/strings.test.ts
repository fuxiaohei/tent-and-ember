import { describe, expect, it } from 'vitest'
import { strings } from '@src/strings'

describe('调试读数文案', () => {
  it('三角形按 K / M / B 进位并保留一位小数，接近整千时进位到更大单位', () => {
    expect(strings.debug.triangleValue(undefined)).toBe('--')
    expect(strings.debug.triangleValue(0)).toBe('0')
    expect(strings.debug.triangleValue(999)).toBe('999')
    expect(strings.debug.triangleValue(1_000)).toBe('1.0K')
    expect(strings.debug.triangleValue(98_089)).toBe('98.1K')
    expect(strings.debug.triangleValue(999_999)).toBe('1.0M')
    expect(strings.debug.triangleValue(1_500_000)).toBe('1.5M')
    expect(strings.debug.triangleValue(1_000_000_000)).toBe('1.0B')
  })
})
