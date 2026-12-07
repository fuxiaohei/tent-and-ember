import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three/webgpu'
import { buildFestivalCenterGeometry } from '@src/game/models/buildings/festivalCenterModel'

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

describe('节庆中心模型', () => {
  it('三份几何都有料；本体 + 旗面不超一格预算带；本体与旗都收在内切圆里', () => {
    const building = buildFestivalCenterGeometry()
    const flag = building.flags[0]!.geometry
    const body = building.parts.body
    const glow = building.parts.glow
    expect({
      filled:
        trisOf(body) > 0 &&
        trisOf(building.parts.shadow) > 0 &&
        glow !== undefined &&
        trisOf(glow) > 0,
      over: trisOf(body) + trisOf(flag) > 4000,
      outside: Math.max(radiusOf(body), radiusOf(flag)) > 0.866,
    }).toEqual({ filled: true, over: false, outside: false })
  })
})
