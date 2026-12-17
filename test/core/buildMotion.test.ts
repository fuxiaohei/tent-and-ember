/**
 * 施工时间轴：骨的进场窗与循环进度 —— 窗前 / 退场后看不见，窗后落定，建完停一拍再倒序拆场。
 */
import { describe, expect, it } from 'vitest'
import {
  TEAR_DOWN,
  bonePoseAt,
  buildProgressOf,
  type BuildEnter,
} from '@src/game/core/buildMotion'

const grow: BuildEnter = { kind: 'grow', at: 0.2, span: 0.2 }
const SETTLED = { visible: true, lift: 0, scale: 1, scaleY: 1, tilt: 0, reveal: 1 }

describe('施工进场姿态', () => {
  it('窗前与退场后不可见，窗内渐进，窗后落定', () => {
    const before = bonePoseAt(grow, 0.19)
    expect(before.visible).toBe(false)
    // 揭开线在地面起步：骨架先全须全尾地立着
    expect(before.reveal).toBe(0)
    expect(bonePoseAt({ ...grow, until: 0.6 }, 0.59).visible).toBe(true)
    expect(bonePoseAt({ ...grow, until: 0.6 }, 0.6).visible).toBe(false)

    const mid = bonePoseAt(grow, 0.3)
    expect(mid.visible).toBe(true)
    expect(mid.scaleY).toBeGreaterThan(0)
    expect(mid.scaleY).toBeLessThan(1)
    expect(bonePoseAt(grow, 0.4)).toEqual(SETTLED)
    expect(bonePoseAt(grow, 1)).toEqual(SETTLED)
  })

  it('零时长的窗一到就落定', () => {
    expect(bonePoseAt({ kind: 'pop', at: 0.5, span: 0 }, 0.5)).toEqual(SETTLED)
  })

  it('落下是加速下落、落地压扁回弹、途中倾角摆正；升起是负抬升；弹出三向缩放', () => {
    const enter: BuildEnter = { kind: 'fall', at: 0, span: 1, drop: 0.2, tilt: 0.2 }
    const dropping = bonePoseAt(enter, 0.3)
    expect(dropping.lift).toBeGreaterThan(0)
    expect(dropping.scaleY).toBe(1)
    expect(dropping.tilt).toBeGreaterThan(0)
    expect(dropping.tilt).toBeLessThan(0.2)
    const landed = bonePoseAt(enter, 0.65)
    expect(landed.lift).toBe(0)
    expect(landed.scaleY).toBeLessThan(1)
    expect(landed.tilt).toBe(0)

    const lift = bonePoseAt({ kind: 'lift', at: 0.2, span: 0.2 }, 0.3)
    expect(lift.lift).toBeLessThan(0)
    const pop = bonePoseAt({ kind: 'pop', at: 0.2, span: 0.2 }, 0.3)
    expect(pop.scale).toBeGreaterThan(0)
    expect(pop.scaleY).toBe(pop.scale)
    expect(bonePoseAt(enter, 1)).toEqual(SETTLED)
    expect(bonePoseAt({ kind: 'lift', at: 0.2, span: 0.2 }, 0.4)).toEqual(SETTLED)
    expect(bonePoseAt({ kind: 'pop', at: 0.2, span: 0.2 }, 0.4)).toEqual(SETTLED)
  })

  it('铺开再撑起：前半横向铺开、揭开线压在最低处，后半线往上扫，落定与建成态一致', () => {
    const enter: BuildEnter = { kind: 'unfurl', at: 0, span: 1 }
    const spread = bonePoseAt(enter, 0.2)
    expect(spread.scale).toBeGreaterThan(0)
    expect(spread.scale).toBeLessThan(1)
    expect(spread.reveal).toBeLessThan(0.2)
    const hoist = bonePoseAt(enter, 0.7)
    expect(hoist.scale).toBe(1)
    expect(hoist.reveal).toBeGreaterThan(0.2)
    expect(hoist.reveal).toBeLessThan(1)
    expect(bonePoseAt(enter, 1)).toEqual(SETTLED)
  })

  it('揭开线只往前走：铺布骨退场后线留在顶上，骨架不再露出来', () => {
    const enter: BuildEnter = { kind: 'unfurl', at: 0.2, span: 0.2, until: 0.6 }
    const gone = bonePoseAt(enter, 0.7)
    expect(gone.visible).toBe(false)
    expect(gone.reveal).toBe(1)
  })
})

describe('施工进度循环', () => {
  it('建完停一拍、再倒序拆场，一轮之后从头再来', () => {
    expect(buildProgressOf(0)).toBe(0)
    expect(buildProgressOf(6)).toBe(1)
    // 拆场段：进度越过 1，但只走一小段
    const tear = buildProgressOf(5.5 + 2.5 + 0.3)
    expect(tear).toBeGreaterThan(1)
    expect(tear).toBeLessThanOrEqual(1 + TEAR_DOWN)
    // 一轮 8.75 秒之后回到起点
    expect(buildProgressOf(8.75 + 1)).toBe(buildProgressOf(1))
  })
})
