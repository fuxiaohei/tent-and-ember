import { describe, expect, it } from 'vitest'
import { GATHER_CAPACITY, SMOKEHOUSE_FETCH_AT } from '@src/game/core/balance'
import { pickFetchKind, stepTool } from '@src/game/core/workshop'
import type { WorkshopWork } from '@src/game/world/schema'

const HOUR = 3600

const work = (over: Partial<WorkshopWork> = {}): WorkshopWork => ({
  coord: { col: 1, row: 1 },
  rawWood: 10,
  rawMetal: 10,
  stored: 0,
  progress: 0,
  lastAt: 0,
  ...over,
})

describe('工坊打工具', () => {
  it('按工作时段出工具：白天 4.5 小时一件、夜里 9 小时；断料 / 满仓 / 同一时刻都只推时间', () => {
    // 08:00~12:30 全在工作时段（工作时段 8~18）
    const day = stepTool(work({ lastAt: 8 * HOUR }), 12.5 * HOUR)
    expect({ rawWood: day.rawWood, rawMetal: day.rawMetal, stored: day.stored }).toEqual({
      rawWood: 8,
      rawMetal: 8,
      stored: 1,
    })
    // 20:00~23:00 是夜里，3 小时只攒 1/3 件：不落账但原料不动
    const night = stepTool(work({ lastAt: 20 * HOUR }), 23 * HOUR)
    expect({
      rawWood: night.rawWood,
      rawMetal: night.rawMetal,
      stored: night.stored,
    }).toEqual({ rawWood: 10, rawMetal: 10, stored: 0 })
    expect(night.progress).toBeCloseTo(1 / 3)
    // 夜里攒满 9 小时正好一件
    const longNight = stepTool(work({ lastAt: 20 * HOUR }), 29 * HOUR)
    expect({
      rawWood: longNight.rawWood,
      rawMetal: longNight.rawMetal,
      stored: longNight.stored,
    }).toEqual({ rawWood: 8, rawMetal: 8, stored: 1 })

    // 任一原料不够 2 或满仓：只推时间，原料 / 进度不动
    const noMetal = stepTool(work({ rawMetal: 1, lastAt: 8 * HOUR }), 14 * HOUR)
    const full = stepTool(work({ stored: GATHER_CAPACITY, lastAt: 8 * HOUR }), 14 * HOUR)
    expect({
      noMetal: {
        rawWood: noMetal.rawWood,
        rawMetal: noMetal.rawMetal,
        stored: noMetal.stored,
        progress: noMetal.progress,
        lastAt: noMetal.lastAt,
      },
      full: {
        rawWood: full.rawWood,
        rawMetal: full.rawMetal,
        stored: full.stored,
        progress: full.progress,
        lastAt: full.lastAt,
      },
    }).toEqual({
      noMetal: { rawWood: 10, rawMetal: 1, stored: 0, progress: 0, lastAt: 14 * HOUR },
      full: {
        rawWood: 10,
        rawMetal: 10,
        stored: GATHER_CAPACITY,
        progress: 0,
        lastAt: 14 * HOUR,
      },
    })

    const state = work({ lastAt: 5 })
    expect(stepTool(state, 5)).toBe(state)
  })

  it('补料挑缺少的种类：先低存量、平手先木；过门槛 / 无来源跳过，都挑不出交回 null', () => {
    const both = work({ rawWood: 5, rawMetal: 3 })
    const tie = work({ rawWood: 5, rawMetal: 5 })
    const woodOk = work({ rawWood: SMOKEHOUSE_FETCH_AT, rawMetal: 4 })
    expect({
      low: pickFetchKind(both, { wood: true, metal: true }),
      tie: pickFetchKind(tie, { wood: true, metal: true }),
      over: pickFetchKind(woodOk, { wood: true, metal: true }),
      poor: pickFetchKind(work({ rawWood: 1, rawMetal: 4 }), { wood: false, metal: true }),
      none: pickFetchKind(woodOk, { wood: true, metal: false }),
    }).toEqual({ low: 'metal', tie: 'wood', over: 'metal', poor: 'metal', none: null })
  })
})
