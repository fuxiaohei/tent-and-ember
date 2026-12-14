import { describe, expect, it } from 'vitest'
import { GATHER_CAPACITY, SMOKEHOUSE_FETCH_AT } from '@src/game/core/balance'
import { pickFetchKind, stepBrick } from '@src/game/core/brickKiln'
import type { BrickKilnWork } from '@src/game/world/schema'

const HOUR = 3600

const work = (over: Partial<BrickKilnWork> = {}): BrickKilnWork => ({
  coord: { col: 1, row: 1 },
  rawWood: 10,
  rawClay: 10,
  stored: 0,
  progress: 0,
  lastAt: 0,
  ...over,
})

describe('砖窑烧砖', () => {
  it('按工作时段出砖：白天 4.5 小时一块、夜里 9 小时；断料 / 满仓 / 同一时刻都只推时间', () => {
    // 08:00~12:30 全在工作时段（工作时段 8~18）
    const day = stepBrick(work({ lastAt: 8 * HOUR }), 12.5 * HOUR)
    expect({ rawWood: day.rawWood, rawClay: day.rawClay, stored: day.stored }).toEqual({
      rawWood: 8,
      rawClay: 8,
      stored: 1,
    })
    // 20:00~23:00 是夜里，3 小时只攒 1/3 块：不落账但原料不动
    const night = stepBrick(work({ lastAt: 20 * HOUR }), 23 * HOUR)
    expect({
      rawWood: night.rawWood,
      rawClay: night.rawClay,
      stored: night.stored,
      progress: night.progress,
    }).toMatchObject({ rawWood: 10, rawClay: 10, stored: 0 })
    expect(night.progress).toBeCloseTo(1 / 3)
    // 夜里攒满 9 小时正好一块
    const longNight = stepBrick(work({ lastAt: 20 * HOUR }), 29 * HOUR)
    expect({
      rawWood: longNight.rawWood,
      rawClay: longNight.rawClay,
      stored: longNight.stored,
    }).toEqual({ rawWood: 8, rawClay: 8, stored: 1 })

    // 任一原料不够 2 或满仓：只推时间，原料 / 进度不动
    const noClay = stepBrick(work({ rawClay: 1, lastAt: 8 * HOUR }), 14 * HOUR)
    const noWood = stepBrick(work({ rawWood: 1, lastAt: 8 * HOUR }), 14 * HOUR)
    const full = stepBrick(work({ stored: GATHER_CAPACITY, lastAt: 8 * HOUR }), 14 * HOUR)
    expect({
      noClay: {
        rawWood: noClay.rawWood,
        rawClay: noClay.rawClay,
        stored: noClay.stored,
        progress: noClay.progress,
        lastAt: noClay.lastAt,
      },
      noWood: {
        rawWood: noWood.rawWood,
        rawClay: noWood.rawClay,
        stored: noWood.stored,
        progress: noWood.progress,
        lastAt: noWood.lastAt,
      },
      full: {
        rawWood: full.rawWood,
        rawClay: full.rawClay,
        stored: full.stored,
        progress: full.progress,
        lastAt: full.lastAt,
      },
    }).toEqual({
      noClay: { rawWood: 10, rawClay: 1, stored: 0, progress: 0, lastAt: 14 * HOUR },
      noWood: { rawWood: 1, rawClay: 10, stored: 0, progress: 0, lastAt: 14 * HOUR },
      full: {
        rawWood: 10,
        rawClay: 10,
        stored: GATHER_CAPACITY,
        progress: 0,
        lastAt: 14 * HOUR,
      },
    })

    const state = work({ lastAt: 5 })
    expect(stepBrick(state, 5)).toBe(state)
  })

  it('补料挑缺少的种类：先低存量、平手先木；过门槛 / 无来源跳过，都挑不出交回 null', () => {
    const both = work({ rawWood: 5, rawClay: 3 })
    const tie = work({ rawWood: 5, rawClay: 5 })
    const woodOk = work({ rawWood: SMOKEHOUSE_FETCH_AT, rawClay: 4 })
    expect({
      low: pickFetchKind(both, { wood: true, clay: true }),
      tie: pickFetchKind(tie, { wood: true, clay: true }),
      overGate: pickFetchKind(woodOk, { wood: true, clay: true }),
      noSource: pickFetchKind(work({ rawWood: 1, rawClay: 4 }), { wood: false, clay: true }),
      onlyOverGate: pickFetchKind(woodOk, { wood: true, clay: false }),
      full: pickFetchKind(work(), { wood: true, clay: true }),
    }).toEqual({
      low: 'clay',
      tie: 'wood',
      overGate: 'clay',
      noSource: 'clay',
      onlyOverGate: null,
      full: null,
    })
  })
})
