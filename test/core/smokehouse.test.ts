import { describe, expect, it } from 'vitest'
import { GATHER_CAPACITY, SMOKEHOUSE_FETCH_AT } from '@src/game/core/balance'
import { pickFetchKind, stepSmoke } from '@src/game/core/smokehouse'
import type { SmokehouseWork } from '@src/game/world/schema'

const HOUR = 3600

const work = (over: Partial<SmokehouseWork> = {}): SmokehouseWork => ({
  coord: { col: 1, row: 1 },
  rawWood: 10,
  rawFish: 10,
  stored: 0,
  progress: 0,
  lastAt: 0,
  ...over,
})

describe('熏鱼坊加工', () => {
  it('白天 3 游戏小时出 1 条熏鱼、每条吃 1 鱼 + 1 木头；夜里 6 小时一条，攒不满不落账', () => {
    // 08:00~11:00 全在工作时段（工作时段 8~18）
    const day = stepSmoke(work({ lastAt: 8 * HOUR }), 11 * HOUR)
    expect({ rawWood: day.rawWood, rawFish: day.rawFish, stored: day.stored }).toEqual({
      rawWood: 9,
      rawFish: 9,
      stored: 1,
    })
    // 20:00~22:00 是夜里，2 小时只攒 1/3 条：不落账但原料不动
    const night = stepSmoke(work({ lastAt: 20 * HOUR }), 22 * HOUR)
    expect({ rawWood: night.rawWood, rawFish: night.rawFish, stored: night.stored }).toEqual({
      rawWood: 10,
      rawFish: 10,
      stored: 0,
    })
    expect(night.progress).toBeCloseTo(1 / 3)
    // 夜里攒满 6 小时正好一条
    const longNight = stepSmoke(work({ lastAt: 20 * HOUR }), 26 * HOUR)
    expect({ rawWood: longNight.rawWood, rawFish: longNight.rawFish, stored: longNight.stored }).toEqual(
      { rawWood: 9, rawFish: 9, stored: 1 },
    )
  })

  it('断料停产不补：任一原料不足 1 时只推时间；满仓同理', () => {
    // 鱼断了就不产，木头也别扣
    const noFish = stepSmoke(work({ rawFish: 0, lastAt: 8 * HOUR }), 14 * HOUR)
    expect({
      rawWood: noFish.rawWood,
      rawFish: noFish.rawFish,
      stored: noFish.stored,
      progress: noFish.progress,
    }).toEqual({ rawWood: 10, rawFish: 0, stored: 0, progress: 0 })
    expect(noFish.lastAt).toBe(14 * HOUR)
    // 木头断了同理
    const noWood = stepSmoke(work({ rawWood: 0, lastAt: 8 * HOUR }), 14 * HOUR)
    expect(noWood.stored).toBe(0)
    const full = stepSmoke(work({ stored: GATHER_CAPACITY, lastAt: 8 * HOUR }), 14 * HOUR)
    expect(full.stored).toBe(GATHER_CAPACITY)
    expect(full.lastAt).toBe(14 * HOUR)
  })

  it('同一时刻重复结算原样交回，不新建对象', () => {
    const state = work({ lastAt: 5 })
    expect(stepSmoke(state, 5)).toBe(state)
  })
})

describe('熏鱼坊补料挑哪种', () => {
  it('两种都缺时先补存量低的；平手先木后鱼', () => {
    const both = work({ rawWood: 5, rawFish: 3 })
    expect(pickFetchKind(both, { wood: true, fish: true })).toBe('fish')
    // 平手：木头先走
    const tie = work({ rawWood: 5, rawFish: 5 })
    expect(pickFetchKind(tie, { wood: true, fish: true })).toBe('wood')
  })

  it('够门槛的不挑、拿不出一车的不参与挑选；都挑不出交回 null', () => {
    // 木头虽少但已过门槛：补鱼
    const woodOk = work({ rawWood: SMOKEHOUSE_FETCH_AT, rawFish: 4 })
    expect(pickFetchKind(woodOk, { wood: true, fish: true })).toBe('fish')
    // 木头更低但没来源：跳过它补鱼
    const woodPoor = work({ rawWood: 1, rawFish: 4 })
    expect(pickFetchKind(woodPoor, { wood: false, fish: true })).toBe('fish')
    // 只剩过门槛的：不补
    expect(pickFetchKind(woodOk, { wood: true, fish: false })).toBeNull()
    expect(pickFetchKind(work(), { wood: true, fish: true })).toBeNull()
  })
})
