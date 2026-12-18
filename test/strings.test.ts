import { describe, expect, it } from 'vitest'
import { MILESTONE_SPECS, type MilestoneId } from '@src/game/core/balance'
import { setLang, strings } from '@src/strings'
import { en } from '@src/strings/en'
import { defaultLang, parseLang } from '@src/strings/lang'
import { zhCN } from '@src/strings/zh-CN'
import { seasonOptions } from '@src/ui/seasonOptions'
import { weatherOptions } from '@src/ui/weatherOptions'

/** 字典里空字符串所在的路径；函数与数字跳过 */
function emptyLeaves(node: unknown, path = ''): string[] {
  if (typeof node === 'string') return node === '' ? [path] : []
  if (typeof node !== 'object' || node === null) return []
  return Object.entries(node).flatMap(([key, child]) => emptyLeaves(child, `${path}.${key}`))
}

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

  it('中文字典里没有空文案', () => {
    expect(emptyLeaves(zhCN)).toEqual([])
  })

  it('切换语种后读到的文案跟着换，选项表里的标签也换；切回复原', () => {
    setLang('zh-CN')
    expect({
      season: strings.season.name.winter,
      newGame: strings.start.newGame,
      seasonOptions: seasonOptions().map((option) => option.label),
      weatherOptions: weatherOptions().map((option) => option.label),
    }).toEqual({
      season: '冬',
      newGame: '新游戏',
      seasonOptions: ['春', '夏', '秋', '冬'],
      weatherOptions: ['自动', '暂停', '晴', '多云', '雨', '雪'],
    })

    setLang('en')
    expect({
      season: strings.season.name.winter,
      newGame: strings.start.newGame,
      seasonOptions: seasonOptions().map((option) => option.label),
    }).toEqual({ season: 'Winter', newGame: 'New Game', seasonOptions: ['Spring', 'Summer', 'Autumn', 'Winter'] })
  })
})

describe('镇志介绍', () => {
  it('覆盖全部里程碑与放下营地，每条 1~3 行非空短句，中英都齐', () => {
    const ids = MILESTONE_SPECS.map((spec) => spec.id)
    const badLines = (lines: readonly string[]): boolean =>
      lines.length < 1 || lines.length > 3 || lines.some((line) => line.trim() === '')
    const report = (goals: { intro: Record<MilestoneId, readonly string[]>; campIntro: readonly string[] }) => ({
      missing: ids.filter((id) => !(id in goals.intro)),
      bad: ids.filter((id) => badLines(goals.intro[id] ?? [])),
      camp: badLines(goals.campIntro),
    })
    expect({ zh: report(zhCN.goals), en: report(en.goals) }).toEqual({
      zh: { missing: [], bad: [], camp: false },
      en: { missing: [], bad: [], camp: false },
    })
  })
})
