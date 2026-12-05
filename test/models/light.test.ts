import { describe, expect, it } from 'vitest'
import { Color } from 'three/webgpu'
import { makeShading } from '@src/game/models/kit/light'

describe('假光', () => {
  it('半球渐变：同色只吃环境光时，朝上的面比朝下的面亮（天光 / 地反的符号）', () => {
    // 只留环境光：明暗差只能来自半球渐变
    const { tri } = makeShading(1, 0)
    const base = new Color('#ffffff')
    const up: number[] = []
    const down: number[] = []
    // 两个三角形都摊在 xz 平面：绕序一个法线朝上、一个朝下
    tri([0], up, [-1, 1, -1], [0, 1, 1], [1, 1, -1], base)
    tri([0], down, [-1, 1, -1], [1, 1, -1], [0, 1, 1], base)
    expect(up[0]).toBeGreaterThan(down[0])
  })
})
