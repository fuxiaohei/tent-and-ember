import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS, DAYS_PER_SEASON } from '@src/game/core/balance'
import { gameSecondsOf } from '@src/game/core/gameTime'
import type { Omen } from '@src/game/core/omen'
import type { SeasonKind } from '@src/game/core/season'
import { weatherAt, type WeatherSpell } from '@src/game/core/weather'

const SEASON_END = (year: number, season: SeasonKind): number =>
  gameSecondsOf(year, season, DAYS_PER_SEASON + 1, 0)

/** 从季头把这一季的过程挨个走出来 */
function spellsOf(seed: number, year: number, season: SeasonKind, omen: Omen): WeatherSpell[] {
  const end = SEASON_END(year, season)
  const spells: WeatherSpell[] = []
  for (let at = gameSecondsOf(year, season, 1, 0); at < end; ) {
    const spell = weatherAt(seed, at, omen)
    spells.push(spell)
    at = spell.end
  }
  return spells
}

describe('天气过程', () => {
  it('天气过程链：同种子可复现且首尾相接收在季尾，时长 0.5~2 天（仅季尾截短），换季必换', () => {
    const a = spellsOf(77, 1, 'autumn', 'autumn-rain')
    expect(a).toEqual(spellsOf(77, 1, 'autumn', 'autumn-rain'))
    expect(a[0]!.start).toBe(gameSecondsOf(1, 'autumn', 1, 0))
    for (const [index, spell] of a.entries()) {
      expect(spell.end).toBeGreaterThan(spell.start)
      if (index > 0) expect(spell.start).toBe(a[index - 1]!.end)
    }
    expect(a.at(-1)!.end).toBe(SEASON_END(1, 'autumn'))
    for (const spell of spellsOf(77, 1, 'winter', 'harsh-winter')) {
      const span = spell.end - spell.start
      expect(span).toBeLessThanOrEqual(2 * DAY_GAME_SECONDS)
      if (spell.end < SEASON_END(1, 'winter')) {
        expect(span).toBeGreaterThanOrEqual(0.5 * DAY_GAME_SECONDS - 1)
      }
    }
    const last = weatherAt(77, gameSecondsOf(1, 'winter', DAYS_PER_SEASON, 23), 'warm-winter')
    expect(last.end).toBe(SEASON_END(1, 'winter'))
    const fresh = weatherAt(77, gameSecondsOf(2, 'spring', 1, 0), 'cold-spring')
    expect(fresh.start).toBe(gameSecondsOf(2, 'spring', 1, 0))
  })

  it('冬天不下雨、夏秋不下雪；春雪只有倒春寒才带得进来', () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const omen of ['warm-winter', 'harsh-winter', 'cold-spring'] as const) {
        for (const spell of spellsOf(seed, 1, 'winter', omen)) {
          expect(spell.weather).not.toBe('rain')
        }
      }
      for (const season of ['summer', 'autumn'] as const) {
        for (const spell of spellsOf(seed, 1, season, 'autumn-rain')) {
          expect(spell.weather).not.toBe('snow')
        }
      }
      for (const spell of spellsOf(seed, 1, 'spring', 'fish-boom')) {
        expect(spell.weather).not.toBe('snow')
      }
    }
    const springSnow = Array.from({ length: 12 }, (_, i) =>
      spellsOf(i + 1, 1, 'spring', 'cold-spring'),
    )
      .flat()
      .filter((spell) => spell.weather === 'snow')
    expect(springSnow.length).toBeGreaterThan(0)
  })

  it('开局那一拍固定晴天：任何种子 / 年景，1 年春第一个过程都是晴天', () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const omen of ['cold-spring', 'harsh-winter', 'autumn-rain'] as const) {
        expect(spellsOf(seed, 1, 'spring', omen)[0]!.weather).toBe('sunny')
      }
    }
  })

  it('配比跟着年景走：严冬多雪、暖冬少雪、秋雨连绵多雨', () => {
    const share = (season: SeasonKind, omen: Omen, weather: WeatherSpell['weather']): number => {
      const all = Array.from({ length: 12 }, (_, i) => spellsOf(i + 1, 1, season, omen)).flat()
      return all.filter((spell) => spell.weather === weather).length / all.length
    }
    expect(share('winter', 'harsh-winter', 'snow')).toBeGreaterThan(0.35)
    expect(share('winter', 'warm-winter', 'snow')).toBeLessThan(0.2)
    expect(share('autumn', 'autumn-rain', 'rain')).toBeGreaterThan(0.4)
    expect(share('autumn', 'fish-boom', 'rain')).toBeLessThan(0.35)
  })
})
