import { describe, expect, it } from 'vitest'
import { Matrix4, Vector3 } from 'three/webgpu'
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
  it('转角与 three.js 的 rotation.y 同向：树烘到世界等于挂到同转角的 Group 下', () => {
    const source = { ...treeAt(1, 0, 0.3), bendX: 1, bendZ: 0 }
    const yaw = Math.PI / 2
    const [tree] = worldTreesOf([source], 5, -2, yaw)
    // 位置与树干倾斜按 rotation.y 转：局部 (1, 0) 转 90° 是 (0, -1)，再落到格心 (5, -2) 上
    const placed = new Vector3(1, 0, 0).applyMatrix4(new Matrix4().makeRotationY(yaw))
    expect(tree!.x).toBeCloseTo(5 + placed.x, 6)
    expect(tree!.z).toBeCloseTo(-2 + placed.z, 6)
    // 树的自转是数学向，跟着挂载转反着叠
    expect(tree!.yaw).toBeCloseTo(0.3 - yaw, 6)
    expect(tree!.bendX).toBeCloseTo(0, 6)
    expect(tree!.bendZ).toBeCloseTo(-1, 6)
  })

  it('空数组返回空，原数组不动', () => {
    expect(worldTreesOf([], 1, 2, 0.5)).toEqual([])
    const source = [treeAt(1, 2, 0.4)]
    worldTreesOf(source, 10, 20, Math.PI)
    expect(source[0]).toMatchObject({ x: 1, z: 2, yaw: 0.4 })
  })
})
