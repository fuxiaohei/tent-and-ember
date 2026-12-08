/**
 * 环境音目标表：时段 × 季节 × 天气 → 四层系数。
 * 只测规则关系（谁该响 / 谁该停 / 雨里压鸟），不测常量字面量。
 */
import { describe, expect, it } from 'vitest'
import { ambienceLevels } from '@src/game/audio/ambience'
import type { DayPhase } from '@src/game/core/dayPhase'
import { SEASON_ORDER } from '@src/game/core/season'
import { WEATHERS } from '@src/game/core/weather'

const PHASES: readonly DayPhase[] = ['dawn', 'day', 'dusk', 'night']

describe('ambienceLevels', () => {
  it('四时段 × 四季 × 四天气全覆盖，四层系数都在 0~1', () => {
    for (const phase of PHASES) {
      for (const season of SEASON_ORDER) {
        for (const weather of WEATHERS) {
          for (const value of Object.values(ambienceLevels(phase, season, weather))) {
            expect(value).toBeGreaterThanOrEqual(0)
            expect(value).toBeLessThanOrEqual(1)
          }
        }
      }
    }
  })

  it('冬天任何时段天气鸟虫都停、风常在', () => {
    for (const phase of PHASES) {
      for (const weather of WEATHERS) {
        const levels = ambienceLevels(phase, 'winter', weather)
        expect(levels.birds).toBe(0)
        expect(levels.insects).toBe(0)
        expect(levels.wind).toBeGreaterThan(0)
      }
    }
  })

  it('雨声只在雨天出；雪天雨停、风比晴天大', () => {
    for (const phase of PHASES) {
      for (const season of SEASON_ORDER) {
        expect(ambienceLevels(phase, season, 'rain').rain).toBeGreaterThan(0)
        expect(ambienceLevels(phase, season, 'sunny').rain).toBe(0)
        expect(ambienceLevels(phase, season, 'snow').rain).toBe(0)
        expect(ambienceLevels(phase, season, 'snow').wind).toBeGreaterThan(
          ambienceLevels(phase, season, 'sunny').wind,
        )
      }
    }
  })

  it('晴朗春日白天有鸟、夏夜有虫；同段雨天鸟比晴天少', () => {
    expect(ambienceLevels('day', 'spring', 'sunny').birds).toBeGreaterThan(0)
    expect(ambienceLevels('night', 'summer', 'sunny').insects).toBeGreaterThan(0)
    expect(ambienceLevels('day', 'spring', 'rain').birds).toBeLessThan(
      ambienceLevels('day', 'spring', 'sunny').birds,
    )
  })
})
