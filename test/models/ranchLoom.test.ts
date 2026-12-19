import { describe, expect, it } from 'vitest'
import type { BufferGeometry } from 'three/webgpu'
import { buildRanchGeometry } from '@src/game/models/buildings/ranchModel'
import { buildRanchSiteGeometry } from '@src/game/models/buildings/ranchSiteModel'
import { buildLoomGeometry } from '@src/game/models/buildings/loomModel'
import { buildLoomSiteGeometry } from '@src/game/models/buildings/loomSiteModel'

const trisOf = (geometry: BufferGeometry): number => geometry.getAttribute('position').count / 3

const radiusOf = (geometry: BufferGeometry): number => {
  const positions = geometry.getAttribute('position')
  let far = 0
  for (let index = 0; index < positions.count; index += 1) {
    far = Math.max(far, Math.hypot(positions.getX(index), positions.getZ(index)))
  }
  return far
}

describe('牧场与织坊模型', () => {
  it.each([
    ['牧场', buildRanchSiteGeometry],
    ['织坊', buildLoomSiteGeometry],
  ] as const)('%s：工地含备料不越界，风摆材质下保持静止', (_, build) => {
    const { body } = build()
    const flex = body.getAttribute('flagFlex')
    expect({
      outside: radiusOf(body) > 0.866,
      flexCount: flex?.count,
      fixed: flex?.array.every((value) => value === 0),
    }).toEqual({
      outside: false,
      flexCount: body.getAttribute('position').count,
      fixed: true,
    })
  })

  it('建成态本体、阴影、门洞光都有料；不超一格预算带且收在内切圆里', () => {
    for (const [name, build] of [
      ['ranch', buildRanchGeometry],
      ['loom', buildLoomGeometry],
    ] as const) {
      const building = build()
      const body = building.parts.body
      expect(
        {
          filled:
            trisOf(body) > 0 &&
            trisOf(building.parts.shadow) > 0 &&
            building.parts.doorGlow !== undefined &&
            trisOf(building.parts.doorGlow) > 0,
          over: trisOf(body) > 4000,
          outside: radiusOf(body) > 0.866,
        },
        name,
      ).toEqual({ filled: true, over: false, outside: false })
    }
  })
})
