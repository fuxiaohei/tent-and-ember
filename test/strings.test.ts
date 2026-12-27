import { describe, expect, it, vi } from 'vitest'
import { readPref } from '@src/pages/home/homePrefs'
import { setLang, strings } from '@src/strings'
import { en } from '@src/strings/en'
import { defaultLang, parseLang } from '@src/strings/lang'
import { zhCN } from '@src/strings/zh-CN'
import { clockValue, countValue, fpsValue, inventoryValue, triangleValue } from '@src/strings/format'
import { seasonOptions } from '@src/ui/seasonOptions'
import { weatherOptions } from '@src/ui/weatherOptions'

/** 字典里空字符串所在的路径；函数与数字跳过 */
function emptyLeaves(node: unknown, path = ''): string[] {
  if (typeof node === 'string') return node === '' ? [path] : []
  if (typeof node !== 'object' || node === null) return []
  return Object.entries(node).flatMap(([key, child]) => emptyLeaves(child, `${path}.${key}`))
}

describe('读数格式', () => {
  it('三角形按 K / M / B 进位并保留一位小数，接近整千时进位到更大单位', () => {
    expect(triangleValue(undefined)).toBe('--')
    expect(triangleValue(0)).toBe('0')
    expect(triangleValue(999)).toBe('999')
    expect(triangleValue(1_000)).toBe('1.0K')
    expect(triangleValue(98_089)).toBe('98.1K')
    expect(triangleValue(999_999)).toBe('1.0M')
    expect(triangleValue(1_500_000)).toBe('1.5M')
    expect(triangleValue(1_000_000_000)).toBe('1.0B')
  })

  it('时钟补零到两位，FPS 进位取整，计数与库存的小数取整，统计没就绪是 "--"', () => {
    expect({
      clock: [clockValue(8, 0), clockValue(23, 50)],
      fps: [fpsValue(undefined), fpsValue(59.6)],
      count: [countValue(undefined), countValue(1234), countValue(121.417)],
      inventory: [inventoryValue(87.5833, 89)],
    }).toEqual({
      clock: ['08:00', '23:50'],
      fps: ['--', '60'],
      count: ['--', '1,234', '121'],
      inventory: ['87/89'],
    })
  })
})

describe('语种', () => {
  it('存的值只认表里的：en / zh-CN 原样，缺省与坏值都是 null', () => {
    expect([
      parseLang('en'),
      parseLang('zh-CN'),
      parseLang(null),
      parseLang(''),
      parseLang('zh'),
      parseLang('EN'),
    ]).toEqual(['en', 'zh-CN', null, null, null, null])
  })

  it('没存过时按浏览器语言的偏好顺序取第一个认得的，都不认得用英文', () => {
    expect([
      defaultLang(['zh-CN', 'zh', 'en']),
      defaultLang(['zh-TW']),
      defaultLang(['fr', 'zh']),
      defaultLang(['en-US', 'zh']),
      defaultLang(['fr']),
      defaultLang([]),
    ]).toEqual(['zh-CN', 'zh-CN', 'zh-CN', 'en', 'en', 'en'])
  })

  it('en / zh 都没有空文案', () => {
    expect({ en: emptyLeaves(en), zh: emptyLeaves(zhCN) }).toEqual({ en: [], zh: [] })
  })

  it('两份字典的键树一致', () => {
    const keysOf = (node: unknown, path = ''): string[] =>
      typeof node === 'function' || typeof node !== 'object' || node === null
        ? [path]
        : Object.entries(node).flatMap(([key, child]) => keysOf(child, `${path}.${key}`))
    expect(keysOf(zhCN)).toEqual(keysOf(en))
  })

  it('切换语种后读到的文案跟着换，选项表里的标签也换；切回复原', () => {
    setLang('zh-CN')
    expect({
      season: strings.season.name.winter,
      weather: strings.weather.name.snow,
      seasonOptions: seasonOptions().map((option) => option.label),
      weatherOptions: weatherOptions().map((option) => option.label),
    }).toEqual({
      season: '冬',
      weather: '雪',
      seasonOptions: ['春', '夏', '秋', '冬'],
      weatherOptions: ['晴', '多云', '雨', '雪'],
    })

    setLang('en')
    expect({
      season: strings.season.name.winter,
      weather: strings.weather.name.snow,
      seasonOptions: seasonOptions().map((option) => option.label),
      weatherOptions: weatherOptions().map((option) => option.label),
    }).toEqual({
      season: 'Winter',
      weather: 'Snow',
      seasonOptions: ['Spring', 'Summer', 'Autumn', 'Winter'],
      weatherOptions: ['Sunny', 'Cloudy', 'Rain', 'Snow'],
    })
  })
})

describe('开关偏好', () => {
  /** 存的原始值塞进假 localStorage，读完就还原 */
  const readWith = (raw: string | null, fallback: boolean): boolean => {
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: () => undefined })
    try {
      return readPref('day-night', fallback)
    } finally {
      vi.unstubAllGlobals()
    }
  }

  it('on / off 照读，缺省与坏值都用 fallback', () => {
    expect([
      readWith('on', false),
      readWith('off', true),
      readWith('oops', true),
      readWith('oops', false),
      readWith(null, true),
    ]).toEqual([true, false, true, false, true])
  })
})
