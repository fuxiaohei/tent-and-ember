/**
 * 施工时间轴：骨的进场窗与循环进度 —— 窗前 / 退场后看不见，窗后落定，一轮完了循环重来。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, buildProgressOf, type BuildEnter } from '@src/game/core/buildMotion'

const grow: BuildEnter = { kind: 'grow', at: 0.2, span: 0.2 }
const SETTLED = { visible: true, lift: 0, scale: 1, scaleY: 1 }

describe('施工进场姿态', () => {
  it('窗前与退场后不可见，窗内渐进，窗后落定', () => {
    expect(bonePoseAt(grow, 0.19).visible).toBe(false)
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

  it('落下带正抬升、升起是负抬升、弹出三向缩放，落定后都归位', () => {
    const fall = bonePoseAt({ kind: 'fall', at: 0.2, span: 0.2 }, 0.3)
    expect(fall.lift).toBeGreaterThan(0)
    const lift = bonePoseAt({ kind: 'lift', at: 0.2, span: 0.2 }, 0.3)
    expect(lift.lift).toBeLessThan(0)
    const pop = bonePoseAt({ kind: 'pop', at: 0.2, span: 0.2 }, 0.3)
    expect(pop.scale).toBeGreaterThan(0)
    expect(pop.scaleY).toBe(pop.scale)
    expect(bonePoseAt({ kind: 'fall', at: 0.2, span: 0.2 }, 0.4)).toEqual(SETTLED)
    expect(bonePoseAt({ kind: 'lift', at: 0.2, span: 0.2 }, 0.4)).toEqual(SETTLED)
    expect(bonePoseAt({ kind: 'pop', at: 0.2, span: 0.2 }, 0.4)).toEqual(SETTLED)
  })

  it('铺开再撑起：前半横向摊开、压扁在地，后半竖向撑起，落定与建成态一致', () => {
    const enter: BuildEnter = { kind: 'unfurl', at: 0, span: 1 }
    const spread = bonePoseAt(enter, 0.2)
    expect(spread.scale).toBeGreaterThan(0)
    expect(spread.scale).toBeLessThan(1)
    expect(spread.scaleY).toBeLessThan(0.2)
    const hoist = bonePoseAt(enter, 0.7)
    expect(hoist.scale).toBe(1)
    expect(hoist.scaleY).toBeGreaterThan(0.2)
    expect(hoist.scaleY).toBeLessThan(1)
    expect(bonePoseAt(enter, 1)).toEqual(SETTLED)
  })
})

describe('施工进度循环', () => {
  it('建完停一会，一轮之后从头再来', () => {
    expect(buildProgressOf(0)).toBe(0)
    expect(buildProgressOf(10)).toBe(1)
    expect(buildProgressOf(13)).toBe(buildProgressOf(1))
    expect(buildProgressOf(13.5)).toBeGreaterThan(buildProgressOf(13))
  })
})
