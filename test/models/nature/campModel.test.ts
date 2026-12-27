import { describe, expect, it } from 'vitest'
import { buildCampGeometry, CAMP_FIRE } from '@src/game/models/nature/campModel'

/** 每个顶点到火心的水平距离 */
function distancesOf(positions: { count: number; getX(i: number): number; getZ(i: number): number }): number[] {
  const list: number[] = []
  for (let index = 0; index < positions.count; index++) {
    list.push(Math.hypot(positions.getX(index) - CAMP_FIRE.x, positions.getZ(index) - CAMP_FIRE.z))
  }
  return list
}

describe('营地火堆的发光几何', () => {
  it('火焰几何带 shader 读的三份属性：摇曳按高度加权、缩放绕根部', () => {
    const { flame } = buildCampGeometry()
    const positions = flame.getAttribute('position')
    const heights = flame.getAttribute('flameH')
    const cores = flame.getAttribute('flameCore')
    const bases = flame.getAttribute('flameBase')
    expect(positions.count).toBeGreaterThan(0)
    // 属性一个不能少、顶点数要对齐；高度因子归一到 0 根 ~ 1 尖，根都钉在原点
    expect([heights.count, cores.count, bases.count]).toEqual([
      positions.count,
      positions.count,
      positions.count,
    ])
    for (let index = 0; index < positions.count; index++) {
      expect(heights.getX(index)).toBeGreaterThanOrEqual(0)
      expect(heights.getX(index)).toBeLessThanOrEqual(1)
    }
    expect(Array.from(bases.array as Float32Array).every((value) => value === 0)).toBe(true)
  })

  it('门洞暖光带顶点色、非空：材质按色乘夜色，缺色整片不亮', () => {
    const { doorGlow } = buildCampGeometry()
    const positions = doorGlow.getAttribute('position')
    const colors = doorGlow.getAttribute('color')
    expect(positions.count).toBeGreaterThan(0)
    expect(colors.itemSize).toBe(3)
    expect(colors.count).toBe(positions.count)
  })

  it('光池是四元组色，透明度沿半径衰减：火心全亮、边缘全透明', () => {
    const { glow } = buildCampGeometry()
    const positions = glow.getAttribute('position')
    const colors = glow.getAttribute('color')
    // 透明度在第四位：推成三元组整池就没有衰减，shader 也读不到 alpha
    expect(colors.itemSize).toBe(4)
    const distances = distancesOf(positions)
    const radius = Math.max(...distances)
    for (let index = 0; index < positions.count; index++) {
      const alpha = colors.getW(index)
      if (distances[index]! < 1e-9) expect(alpha).toBe(1)
      if (distances[index]! > radius * 0.99) expect(alpha).toBe(0)
    }
  })
})
