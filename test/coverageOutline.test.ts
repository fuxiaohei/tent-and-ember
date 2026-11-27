import { describe, expect, it } from 'vitest'
import { buildCoverageOutline } from '@src/game/render/coverageOutline'

/** 每段虚线两个三角形，共 18 个数 */
const DASH_FLOATS = 18
const BAND = 0.1
const DASH = 0.2
const GAP = 0.05
/** 一条边长 1，每段 0.25 → 每条边 4 段 */
const DASHES_PER_EDGE = 4

describe('覆盖范围的虚线轮廓', () => {
  it('单格是六条边；相邻两格合成一圈，内部那条边不画', () => {
    const one = buildCoverageOutline([{ col: 2, row: 2 }], BAND, DASH, GAP, 0.02)
    expect(one).toHaveLength(6 * DASHES_PER_EDGE * DASH_FLOATS)

    const two = buildCoverageOutline(
      [
        { col: 2, row: 2 },
        { col: 3, row: 2 },
      ],
      BAND,
      DASH,
      GAP,
      0.02,
    )
    expect(two).toHaveLength(10 * DASHES_PER_EDGE * DASH_FLOATS)
  })

  it('虚线贴地，高度按传入的层高铺', () => {
    const y = buildCoverageOutline([{ col: 2, row: 2 }], BAND, DASH, GAP, 0.02).filter(
      (_, index) => index % 3 === 1,
    )
    expect(new Set(y)).toEqual(new Set([0.02]))
  })
})
