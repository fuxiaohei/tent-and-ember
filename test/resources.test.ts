import { describe, expect, it } from 'vitest'
import { DEFAULT_RESOURCES } from '@src/game/core/balance'
import { formatResource, resourceStockOf, trendOf } from '@src/game/core/resources'

describe('资源', () => {
  it('不传参数得到默认存量：木 20 / 石 0 / 食 100 / 鱼 0', () => {
    expect(resourceStockOf(null)).toEqual({ wood: 20, stone: 0, food: 100, fish: 0 })
  })

  it('resource 参数把四项都设成它，0 是合法值', () => {
    expect(resourceStockOf('1000')).toEqual({ wood: 1000, stone: 1000, food: 1000, fish: 1000 })
    expect(resourceStockOf('0')).toEqual({ wood: 0, stone: 0, food: 0, fish: 0 })
  })

  it('非法参数回落默认表', () => {
    for (const raw of ['', '-5', '1.5', 'abc', ' 1000', '99999999999999999999']) {
      expect(resourceStockOf(raw)).toEqual(DEFAULT_RESOURCES)
    }
  })

  it('趋势按 1 小时内的变化判方向，差值 0 是平', () => {
    expect(trendOf(20, 25)).toBe('up')
    expect(trendOf(20, 15)).toBe('down')
    expect(trendOf(20, 20)).toBe('flat')
    expect(trendOf(0, 0)).toBe('flat')
  })

  it('数值文本：≤ 1000 原样，> 1000 千进档、不足补零，进位换档', () => {
    expect(formatResource(20)).toBe('20')
    expect(formatResource(1000)).toBe('1000')
    expect(formatResource(1200)).toBe('1.20K')
    expect(formatResource(12000)).toBe('12.0K')
    expect(formatResource(120000)).toBe('120K')
    expect(formatResource(9999)).toBe('10.0K')
    expect(formatResource(999999)).toBe('1.00M')
  })

  it('任意合法输入的文本不超过 5 个字符、小数点最多一个', () => {
    const samples = [
      0, 1001, 9999, 99950, 999499, 999949, 999999, 999999999, 999999999999,
      Number.MAX_SAFE_INTEGER,
    ]
    for (const value of samples) {
      const text = formatResource(value)
      expect(text.length).toBeLessThanOrEqual(5)
      expect(text.split('.').length).toBeLessThanOrEqual(2)
    }
  })
})
