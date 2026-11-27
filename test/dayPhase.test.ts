import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import { dayPhaseAt } from '@src/game/core/dayPhase'

const at = (hours: number, minutes = 0): number => hours * 3600 + minutes * 60

describe('昼夜四段', () => {
  it('边界落在整点：05 / 06 / 17 / 18 点各换一段', () => {
    expect(dayPhaseAt(at(4, 59))).toEqual({ phase: 'night', progress: 0 })
    expect(dayPhaseAt(at(5)).phase).toBe('dawn')
    expect(dayPhaseAt(at(5, 59)).phase).toBe('dawn')
    expect(dayPhaseAt(at(6)).phase).toBe('day')
    expect(dayPhaseAt(at(16, 59)).phase).toBe('day')
    expect(dayPhaseAt(at(17)).phase).toBe('dusk')
    expect(dayPhaseAt(at(17, 59)).phase).toBe('dusk')
    expect(dayPhaseAt(at(18)).phase).toBe('night')
    expect(dayPhaseAt(at(23, 59))).toEqual({ phase: 'night', progress: 0 })
  })

  it('清晨与黄昏的进度按时长匀速走，其余时段为 0', () => {
    expect(dayPhaseAt(at(5)).progress).toBe(0)
    expect(dayPhaseAt(at(5, 30)).progress).toBeCloseTo(0.5)
    expect(dayPhaseAt(at(17, 30)).progress).toBeCloseTo(0.5)
    expect(dayPhaseAt(at(6))).toEqual({ phase: 'day', progress: 0 })
    expect(dayPhaseAt(at(18))).toEqual({ phase: 'night', progress: 0 })
  })

  it('跨天与负秒数按一天回绕，非法值按 0 点处理', () => {
    expect(dayPhaseAt(at(7) + DAY_GAME_SECONDS * 3)).toEqual(dayPhaseAt(at(7)))
    expect(dayPhaseAt(-60)).toEqual(dayPhaseAt(DAY_GAME_SECONDS - 60))
    expect(dayPhaseAt(Number.NaN)).toEqual({ phase: 'night', progress: 0 })
  })
})
