import { describe, expect, it } from 'vitest'
import { Ray, Vector3 } from 'three/webgpu'
import { BASE_Y } from '@src/game/models/kit/palette'
import { KILN } from '@src/game/models/buildings/brickKilnStyle'
import { buildClayPitBuildSkeleton } from '@src/game/models/buildings/clayPitBuildModel'
import { buildClayPitGeometry } from '@src/game/models/buildings/clayPitModel'
import { buildClayPitSiteGeometry } from '@src/game/models/buildings/clayPitSiteModel'
import { buildBrickKilnBuildSkeleton } from '@src/game/models/buildings/brickKilnBuildModel'
import { buildBrickKilnGeometry } from '@src/game/models/buildings/brickKilnModel'
import { buildBrickKilnSiteGeometry } from '@src/game/models/buildings/brickKilnSiteModel'
import { hits, outsideTile } from './buildSkeletonCheck'

describe('采土场与砖窑施工', () => {
  it.each([
    { name: '采土场', finished: buildClayPitGeometry, site: buildClayPitSiteGeometry, build: buildClayPitBuildSkeleton },
    { name: '砖窑', finished: buildBrickKilnGeometry, site: buildBrickKilnSiteGeometry, build: buildBrickKilnBuildSkeleton },
  ])('$name 成品、工地与施工件连同阴影收在单格内切圆内', ({ finished, site, build }) => {
    const parts = build().flatMap(bone => bone.kind === 'parts' ? [bone.parts] : [])
    expect(outsideTile([finished().parts, site(), ...parts])).toEqual([])
  })

  it('砌墙、封顶前后窑膛始终中空，拱门和烟道贯通，膛底和背墙封住', () => {
    const origin = new Vector3(KILN.x, BASE_Y + 0.1, KILN.z)
    const front = new Vector3(-Math.sin(KILN.yaw), 0, Math.cos(KILN.yaw))
    const up = new Ray(origin, new Vector3(0, 1, 0))
    const courses = buildBrickKilnBuildSkeleton().filter(b => b.kind === 'parts')
      .filter(b => b.parts.body.name.includes('-course-'))
    const right = new Vector3(front.z, 0, -front.x)
    const sections = courses.map(({ parts }, i) => {
      const door = origin.clone().addScaledVector(front, 0.252)
      door.y = BASE_Y + KILN.shoulder * (i + 0.5) / 3
      return [hits(parts.body, up), hits(parts.body, new Ray(door, right)), hits(parts.body, new Ray(door, right.clone().negate()))]
    })
    const paths = [buildBrickKilnSiteGeometry(), buildBrickKilnGeometry().parts].map(({ body }) => ({
      chimney: hits(body, up), door: hits(body, new Ray(origin, front)),
      back: hits(body, new Ray(origin, front.clone().negate())), floor: hits(body, new Ray(origin, new Vector3(0, -1, 0))),
    }))
    const hollow = { chimney: false, door: false, back: true, floor: true }
    expect({ sections, paths }).toEqual({ sections: Array(3).fill([false, true, true]), paths: [hollow, hollow] })
  })

  it('砖窑封顶后才点火，完工时火苗留在窑口，烟从烟囱顶缘中心冒出', () => {
    const parts = buildBrickKilnGeometry().parts
    const bones = buildBrickKilnBuildSkeleton().filter(b => b.kind === 'parts')
    const flue = bones.find(b => b.parts.body.name.endsWith('-flue'))!
    const fire = bones.find(b => b.parts.flameAt)!
    flue.parts.body.computeBoundingBox()
    const { min, max } = flue.parts.body.boundingBox!
    expect({ sealed: flue.enter.at + flue.enter.span <= fire.enter.at, flame: fire.parts.flameAt, smoke: parts.smoke?.at })
      .toEqual({ sealed: true, flame: parts.flameAt, smoke: {
        x: expect.closeTo((min.x + max.x) / 2, 5), y: expect.closeTo(max.y, 5), z: expect.closeTo((min.z + max.z) / 2, 5),
      } })
  })
})
