import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three/webgpu'
import { buildTavernGeometry } from '@src/game/models/buildings/tavernModel'

/** 非索引几何：顶点数 ÷ 3 = 三角形数 */
const trisOf = (geometry: BufferGeometry): number => geometry.getAttribute('position').count / 3

/** 几何里离格心最远的水平距离 */
const radiusOf = (geometry: BufferGeometry): number => {
  const positions = geometry.getAttribute('position')
  let far = 0
  for (let index = 0; index < positions.count; index += 1) {
    far = Math.max(far, Math.hypot(positions.getX(index), positions.getZ(index)))
  }
  return far
}

describe('酒馆模型', () => {
  it('三份几何都有料；本体不超一格预算带；本体收在内切圆里', () => {
    const building = buildTavernGeometry()
    const body = building.parts.body
    expect({
      filled:
        trisOf(body) > 0 &&
        trisOf(building.parts.shadow) > 0 &&
        building.parts.doorGlow !== undefined &&
        trisOf(building.parts.doorGlow) > 0,
      over: trisOf(body) > 4000,
      outside: radiusOf(body) > 0.866,
    }).toEqual({ filled: true, over: false, outside: false })
  })
})
