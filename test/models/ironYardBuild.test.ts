import { Ray, Vector3 } from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { bonePoseAt } from '@src/game/core/buildMotion'
import { BASE_Y } from '@src/game/models/kit/palette'
import { buildIronMineBuildSkeleton } from '@src/game/models/buildings/ironMineBuildModel'
import { buildIronMineGeometry } from '@src/game/models/buildings/ironMineModel'
import { buildIronMineSiteGeometry } from '@src/game/models/buildings/ironMineSiteModel'
import { SHAFT } from '@src/game/models/buildings/ironMineStyle'
import { buildWorkshopBuildSkeleton } from '@src/game/models/buildings/workshopBuildModel'
import { buildWorkshopGeometry } from '@src/game/models/buildings/workshopModel'
import { buildWorkshopSiteGeometry } from '@src/game/models/buildings/workshopSiteModel'
import { FORGE } from '@src/game/models/buildings/workshopStyle'
import { hits, outsideTile } from './buildSkeletonCheck'

describe('采矿场与工坊施工', () => {
  it.each([
    { name: '采矿场', finished: buildIronMineGeometry, site: buildIronMineSiteGeometry, build: buildIronMineBuildSkeleton },
    { name: '工坊', finished: buildWorkshopGeometry, site: buildWorkshopSiteGeometry, build: buildWorkshopBuildSkeleton },
  ])('$name 成品、工地与施工件连同阴影收在单格内切圆内', ({ finished, site, build }) => {
    const parts = build().flatMap(bone => bone.kind === 'parts' ? [bone.parts] : [])
    expect(outsideTile([finished().parts, site(), ...parts])).toEqual([])
  })

  it('矿桶从井沿内起升，桶底不穿井底，吊索两端始终接着滑轮与绳结', () => {
    const bones = buildIronMineBuildSkeleton().filter(b => b.kind === 'parts')
    const cable = bones.find(b => b.enter.cable)!
    const bucket = bones.find(b => b.enter.kind === 'lift' && !b.enter.cable)!
    const floor = bones.find(b => b.parts.body.name.endsWith('-shaft'))!
    const rim = bones.filter(b => b.parts.body.name.includes('-curb-'))
    const maxY = (bone: typeof cable) => {
      bone.parts.body.computeBoundingBox()
      return bone.parts.body.boundingBox!.max.y
    }
    const knot = maxY(bucket), top = maxY(cable)
    const ropeEnd = cable.parts.body.boundingBox!.min.y
    const startY = bucket.parts.body.boundingBox!.min.y + bonePoseAt(bucket.enter, bucket.enter.at).lift
    const origin = new Vector3(SHAFT.x, startY, SHAFT.z)
    const up = new Vector3(0, 1, 0)
    expect({
      inside: startY < Math.max(...rim.map(maxY)),
      open: ![floor, ...rim].some(b => hits(b.parts.body, new Ray(origin, up))),
      bottom: hits(floor.parts.body, new Ray(origin, up.clone().negate())),
    }).toEqual({ inside: true, open: true, bottom: true })
    for (const t of [0, 0.25, 0.5, 1]) {
      const progress = bucket.enter.at + bucket.enter.span * t
      const rope = bonePoseAt(cable.enter, progress), load = bonePoseAt(bucket.enter, progress)
      expect(rope.visible && load.visible).toBe(true)
      expect(top * rope.scaleY + rope.lift).toBeCloseTo(top, 5)
      expect(ropeEnd * rope.scaleY + rope.lift - load.lift).toBeCloseTo(ropeEnd, 5)
      expect(knot - ropeEnd).toBeGreaterThanOrEqual(-0.00001)
      expect(knot - ropeEnd).toBeLessThan(0.01)
    }
  })

  it('锻炉开口通向烟道，背墙和炉床封住，安好炉罩再点火', () => {
    const parts = buildWorkshopGeometry().parts
    const bones = buildWorkshopBuildSkeleton().filter(b => b.kind === 'parts')
    const hood = bones.find(b => b.parts.body.name.endsWith('-hood'))!
    const fire = bones.find(b => b.parts.flameAt)!
    const origin = new Vector3(FORGE.x, BASE_Y + (FORGE.bed + FORGE.lintel) / 2, FORGE.z)
    const front = new Vector3(-Math.sin(FORGE.yaw), 0, Math.cos(FORGE.yaw))
    expect({
      mouth: hits(parts.body, new Ray(origin, front)), chimney: hits(parts.body, new Ray(origin, new Vector3(0, 1, 0))),
      back: hits(parts.body, new Ray(origin, front.clone().negate())), bed: hits(parts.body, new Ray(origin, new Vector3(0, -1, 0))),
      ready: hood.enter.at + hood.enter.span <= fire.enter.at, flame: fire.parts.flameAt,
    }).toEqual({ mouth: false, chimney: false, back: true, bed: true, ready: true, flame: parts.flameAt })
  })
})
