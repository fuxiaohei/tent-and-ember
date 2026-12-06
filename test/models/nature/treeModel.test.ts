import { describe, expect, it } from 'vitest'
import { worldTreesOf } from '@src/game/models/nature/treeModel'
import type { TreeItem } from '@src/game/models/types'

function treeAt(x: number, z: number, yaw = 0): TreeItem {
  return {
    x,
    z,
    scale: 1,
    yaw,
    tone: 0,
    variant: 0,
    bendX: 0,
    bendZ: 0,
    swayPhase: 0,
    swayAmp: 0.02,
    swayRate: 1,
  }
}

describe('院树摆到世界', () => {
  it('绕格子中心转 90°：位置与树干倾斜一起转，朝向加同一个转角', () => {
    const source = { ...treeAt(1, 0, 0.3), bendX: 1, bendZ: 0 }
    const [tree] = worldTreesOf([source], 5, -2, Math.PI / 2)
    // 局部 (1, 0) 绕 y 转 90° 是 (0, 1)，再落到格心 (5, -2) 上
    expect(tree!.x).toBeCloseTo(5, 6)
    expect(tree!.z).toBeCloseTo(-1, 6)
    expect(tree!.yaw).toBeCloseTo(0.3 + Math.PI / 2, 6)
    // 树干倾斜的方向也跟着转
    expect(tree!.bendX).toBeCloseTo(0, 6)
    expect(tree!.bendZ).toBeCloseTo(1, 6)
  })

  it('空数组返回空，原数组不动', () => {
    expect(worldTreesOf([], 1, 2, 0.5)).toEqual([])
    const source = [treeAt(1, 2, 0.4)]
    worldTreesOf(source, 10, 20, Math.PI)
    expect(source[0]).toMatchObject({ x: 1, z: 2, yaw: 0.4 })
  })
})
