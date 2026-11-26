import { describe, expect, it } from 'vitest'
import { GAME_SPEEDS, advanceGameSeconds, clockAt } from '@src/game/core/gameTime'

describe('游戏时间', () => {
  it('1× 现实 1 秒推进 10 游戏分钟，2× / 4× 按倍率翻倍', () => {
    expect(advanceGameSeconds(0, 1, 1)).toBe(600)
    expect(advanceGameSeconds(0, 1, 2)).toBe(1200)
    expect(advanceGameSeconds(0, 0.5, 4)).toBe(1200)
    expect(advanceGameSeconds(123, 0, 1)).toBe(123)
    expect(advanceGameSeconds(123, -1, 4)).toBe(123)
    expect(advanceGameSeconds(123, Number.NaN, 2)).toBe(123)
    // 0 = 暂停
    expect(advanceGameSeconds(123, 1, 0)).toBe(123)
    expect([...GAME_SPEEDS]).toEqual([1, 2, 4])
  })

  it('时钟向下取到 10 分钟整点，跨天回绕', () => {
    expect(clockAt(8 * 3600)).toEqual({ hours: 8, minutes: 0 })
    expect(clockAt(8 * 3600 + 10 * 60 + 7)).toEqual({ hours: 8, minutes: 10 })
    expect(clockAt(11 * 3600 + 17 * 60)).toEqual({ hours: 11, minutes: 10 })
    expect(clockAt(24 * 3600 + 5 * 60)).toEqual({ hours: 0, minutes: 0 })
    // 负数也按一天回绕：23:59:59 读作 23:50
    expect(clockAt(-1)).toEqual({ hours: 23, minutes: 50 })
    expect(clockAt(Number.NaN)).toEqual({ hours: 0, minutes: 0 })
  })
})
