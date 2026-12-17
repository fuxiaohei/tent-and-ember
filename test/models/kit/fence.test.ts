/**
 * 折线栏的横杆跨过转折桩连成整条：两段折线（posts=2）与等价的一段直栏（posts=3）几何量一致。
 */
import { describe, expect, it } from 'vitest'
import { fenceLinePosts, pushFenceLine, type FenceLineShape } from '@src/game/models/kit/fence'

describe('折线栏', () => {
  it('横杆跨过转折桩连成整条：两段折线与等价的直栏顶点数一致', () => {
    const a = { x: 0, z: 0 }
    const mid = { x: 0.4, z: 0 }
    const b = { x: 0.8, z: 0 }
    const straight: FenceLineShape = { points: [a, b], posts: 3, height: 0.18 }
    const bent: FenceLineShape = { points: [a, mid, b], posts: 2, height: 0.18 }
    expect(fenceLinePosts(bent)).toHaveLength(fenceLinePosts(straight).length)

    const straightPositions: number[] = []
    const straightColors: number[] = []
    pushFenceLine(straightPositions, straightColors, straight)
    const bentPositions: number[] = []
    const bentColors: number[] = []
    pushFenceLine(bentPositions, bentColors, bent)
    expect(bentPositions.length).toBe(straightPositions.length)
    expect(bentColors.length).toBe(bentPositions.length)
  })
})
