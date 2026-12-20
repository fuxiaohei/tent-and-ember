import { describe, expect, it } from 'vitest'
import { outsideTile } from './buildSkeletonCheck'
import { BASE_Y } from '@src/game/models/kit/palette'
import { buildMarketGeometry } from '@src/game/models/buildings/marketModel'
import { buildMarketSiteGeometry } from '@src/game/models/buildings/marketSiteModel'
import { buildMarketBuildSkeleton } from '@src/game/models/buildings/marketBuildModel'
import { STALL } from '@src/game/models/buildings/marketStyle'

const parts = buildMarketBuildSkeleton().filter(bone => bone.kind === 'parts')
const finished = buildMarketGeometry().parts

describe('市场施工', () => {
  it('施工和建成的棚面都固定在梁上，两侧垂边随风摆动', () => {
    const roof = parts.find(bone => bone.parts.body.name.endsWith('stall-roof'))!.parts.body
    const eave = BASE_Y + STALL.eave
    const p = roof.getAttribute('position')
    const flex = roof.getAttribute('flagFlex')
    const body = finished.body.getAttribute('position')
    const wind = finished.body.getAttribute('flagFlex')
    const key = (a: typeof p, i: number) => `${a.getX(i)},${a.getY(i)},${a.getZ(i)}`
    const built = new Map(Array.from({ length: body.count }, (_, i) => [key(body, i), wind.getX(i)] as const))
    const moving = new Set<number>()
    for (let i = 0; i < p.count; i++) {
      expect(built.get(key(p, i))).toBe(flex.getX(i))
      if (p.getY(i) >= eave - 1e-6) expect(flex.getX(i)).toBe(0)
      if (flex.getX(i) > 0.9) {
        const v = (p.getZ(i) - STALL.z) * Math.cos(STALL.yaw) - (p.getX(i) - STALL.x) * Math.sin(STALL.yaw)
        moving.add(Math.sign(v))
      }
    }
    expect(moving).toEqual(new Set([-1, 1]))
  })

  it('工地、施工件、成品和脚下阴影都收在一格内切圆里', () => {
    expect(outsideTile([finished, buildMarketSiteGeometry(), ...parts.map(bone => bone.parts)])).toEqual([])
  })
})
