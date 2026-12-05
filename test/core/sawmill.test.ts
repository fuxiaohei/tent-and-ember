import { describe, expect, it } from 'vitest'
import { GATHER_CAPACITY } from '@src/game/core/balance'
import { stepTimber } from '@src/game/core/sawmill'
import type { SawmillWork } from '@src/game/world/schema'

const HOUR = 3600

const work = (over: Partial<SawmillWork> = {}): SawmillWork => ({
  coord: { col: 1, row: 1 },
  raw: 10,
  stored: 0,
  progress: 0,
  lastAt: 0,
  ...over,
})

describe('锯木厂加工', () => {
  it('白天 3 游戏小时出 1 块板、每块吃 2 木；夜里 6 小时一块，攒不满不落账', () => {
    // 08:00~11:00 全在工作时段（工作时段 8~18）
    const day = stepTimber(work({ lastAt: 8 * HOUR }), 11 * HOUR)
    expect({ raw: day.raw, stored: day.stored }).toEqual({ raw: 8, stored: 1 })
    // 20:00~22:00 是夜里，2 小时只攒 1/3 块：不落账但原料不动
    const night = stepTimber(work({ lastAt: 20 * HOUR }), 22 * HOUR)
    expect({ raw: night.raw, stored: night.stored }).toEqual({ raw: 10, stored: 0 })
    expect(night.progress).toBeCloseTo(1 / 3)
    // 夜里攒满 6 小时正好一块
    const longNight = stepTimber(work({ lastAt: 20 * HOUR }), 26 * HOUR)
    expect({ raw: longNight.raw, stored: longNight.stored }).toEqual({ raw: 8, stored: 1 })
  })

  it('断料停产不补：原料不足 2 时只推时间；满仓同理', () => {
    const starved = stepTimber(work({ raw: 1, lastAt: 8 * HOUR }), 14 * HOUR)
    expect({ raw: starved.raw, stored: starved.stored, progress: starved.progress }).toEqual({
      raw: 1,
      stored: 0,
      progress: 0,
    })
    expect(starved.lastAt).toBe(14 * HOUR)
    const full = stepTimber(work({ stored: GATHER_CAPACITY, lastAt: 8 * HOUR }), 14 * HOUR)
    expect(full.stored).toBe(GATHER_CAPACITY)
    expect(full.lastAt).toBe(14 * HOUR)
  })

  it('同一时刻重复结算原样交回，不新建对象', () => {
    const state = work({ lastAt: 5 })
    expect(stepTimber(state, 5)).toBe(state)
  })
})
