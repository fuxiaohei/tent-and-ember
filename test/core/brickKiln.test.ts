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
  it('白天 4.5 游戏小时出 1 块砖、每块吃 2 木头 + 2 黏土；夜里 9 小时一块，攒不满不落账', () => {
    // 08:00~12:30 全在工作时段（工作时段 8~18）
    const day = stepBrick(work({ lastAt: 8 * HOUR }), 12.5 * HOUR)
    expect({ rawWood: day.rawWood, rawClay: day.rawClay, stored: day.stored }).toEqual({
      rawWood: 8,
      rawClay: 8,
      stored: 1,
    })
    // 20:00~23:00 是夜里，3 小时只攒 1/3 块：不落账但原料不动
    const night = stepBrick(work({ lastAt: 20 * HOUR }), 23 * HOUR)
    expect({ rawWood: night.rawWood, rawClay: night.rawClay, stored: night.stored }).toEqual({
      rawWood: 10,
      rawClay: 10,
      stored: 0,
    })
    expect(night.progress).toBeCloseTo(1 / 3)
    // 夜里攒满 9 小时正好一块
    const longNight = stepBrick(work({ lastAt: 20 * HOUR }), 29 * HOUR)
    expect({
      rawWood: longNight.rawWood,
      rawClay: longNight.rawClay,
      stored: longNight.stored,
    }).toEqual({ rawWood: 8, rawClay: 8, stored: 1 })
  })

  it('断料停产不补：任一原料不足 2 时只推时间；满仓同理', () => {
    // 黏土只剩 1，不够一块：木头也别扣
    const noClay = stepBrick(work({ rawClay: 1, lastAt: 8 * HOUR }), 14 * HOUR)
    expect({
      rawWood: noClay.rawWood,
      rawClay: noClay.rawClay,
      stored: noClay.stored,
      progress: noClay.progress,
    }).toEqual({ rawWood: 10, rawClay: 1, stored: 0, progress: 0 })
    expect(noClay.lastAt).toBe(14 * HOUR)
    // 木头断了同理
    const noWood = stepBrick(work({ rawWood: 1, lastAt: 8 * HOUR }), 14 * HOUR)
    expect(noWood.stored).toBe(0)
    const full = stepBrick(work({ stored: GATHER_CAPACITY, lastAt: 8 * HOUR }), 14 * HOUR)
    expect(full.stored).toBe(GATHER_CAPACITY)
    expect(full.lastAt).toBe(14 * HOUR)
  })

  it('同一时刻重复结算原样交回，不新建对象', () => {
    const state = work({ lastAt: 5 })
    expect(stepBrick(state, 5)).toBe(state)
  })
})

describe('砖窑补料挑哪种', () => {
  it('两种都缺时先补存量低的；平手先木后黏土', () => {
    const both = work({ rawWood: 5, rawClay: 3 })
    expect(pickFetchKind(both, { wood: true, clay: true })).toBe('clay')
    // 平手：木头先走
    const tie = work({ rawWood: 5, rawClay: 5 })
    expect(pickFetchKind(tie, { wood: true, clay: true })).toBe('wood')
  })

  it('够门槛的不挑、拿不出一车的不参与挑选；都挑不出交回 null', () => {
    // 木头虽少但已过门槛：补黏土
    const woodOk = work({ rawWood: SMOKEHOUSE_FETCH_AT, rawClay: 4 })
    expect(pickFetchKind(woodOk, { wood: true, clay: true })).toBe('clay')
    // 木头更低但没来源：跳过它补黏土
    const woodPoor = work({ rawWood: 1, rawClay: 4 })
    expect(pickFetchKind(woodPoor, { wood: false, clay: true })).toBe('clay')
    // 只剩过门槛的：不补
    expect(pickFetchKind(woodOk, { wood: true, clay: false })).toBeNull()
    expect(pickFetchKind(work(), { wood: true, clay: true })).toBeNull()
  })
})
