import { describe, expect, it } from 'vitest'
import { Color, Vector3 } from 'three/webgpu'
import { makeShading, tri as buildingTri } from '@src/game/models/kit/light'

/** 一个法线朝 `normal` 的三角形，喂给建筑族的假光照，交出三个顶点色 */
function faceColors(tri: typeof buildingTri, normal: Vector3): number[] {
  const n = normal.clone().normalize()
  const helper = Math.abs(n.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
  const u = helper.cross(n).normalize().multiplyScalar(0.1)
  const v = n.clone().cross(u).normalize().multiplyScalar(0.1)
  const colors: number[] = []
  tri([0], colors, [0, 0, 0], [u.x, u.y, u.z], [v.x, v.y, v.z], new Color('#ffffff'), 1)
  return colors
}

const luma = (colors: readonly number[]): number =>
  0.2126 * colors[0]! + 0.7152 * colors[1]! + 0.0722 * colors[2]!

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

  it('建筑假光照保持受光 / 背光的亮度跨度，且受光面不削成死白', () => {
    const light = new Vector3(-0.45, 0.85, -0.3).normalize()
    const lit = faceColors(buildingTri, light)
    const shade = faceColors(buildingTri, light.clone().negate())
    const ratio = luma(lit) / luma(shade)
    expect(ratio).toBeGreaterThanOrEqual(1.6)
    expect(ratio).toBeLessThanOrEqual(2.4)
    expect(Math.max(...lit)).toBeLessThanOrEqual(1.15)
    expect(luma(shade)).toBeGreaterThanOrEqual(0.45)
  })
})
