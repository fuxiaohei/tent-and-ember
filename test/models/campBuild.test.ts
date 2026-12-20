/**
 * 营地施工骨架：时间窗全落在施工进度轴内 —— 窗口越界的骨永远不会出现；
 * 每根静件骨都得有本体，空几何那根骨就是白挂的。
 */
import { describe, expect, it } from 'vitest'
import { TEAR_DOWN } from '@src/game/core/buildMotion'
import { HEX_SIZE } from '@src/game/core/hex/coords'
import { buildCampSiteGeometry } from '@src/game/models/buildings/campSiteModel'
import { partsGeometryOf, visibleFlags, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildCampBuildSkeleton } from '@src/game/models/buildings/campBuildModel'
import { buildCampGeometry } from '@src/game/models/buildings/campModel'
import { buildGrandCampBuildSkeleton } from '@src/game/models/buildings/grandCampBuildModel'
import { buildGrandCampGeometry } from '@src/game/models/buildings/grandCampModel'
import { buildGrandCampFoundation, buildGrandCampSiteGeometry } from '@src/game/models/buildings/grandCampSiteModel'
import { ANNEX_X } from '@src/game/models/buildings/grandCampStyle'

describe('营地施工骨架', () => {
  it('时间窗都在 0~1 之内，退场落在进场之后，静件骨都有本体', () => {
    const bones = buildCampBuildSkeleton()
    expect(bones.length).toBeGreaterThan(8)
    for (const bone of bones) {
      const { at, span, until } = bone.enter
      expect(at).toBeGreaterThanOrEqual(0)
      expect(span).toBeGreaterThan(0)
      expect(at + span).toBeLessThanOrEqual(1)
      if (until !== undefined) {
        expect(until).toBeGreaterThan(at)
        // 拆场段的退场窗在 1 之后，但不许越过拆场段
        expect(until).toBeLessThanOrEqual(1 + TEAR_DOWN)
      }
      if (bone.kind !== 'parts') continue
      expect(bone.parts.body.getAttribute('position').count).toBeGreaterThan(0)
    }
  })

  it('骨按施工顺序排：起手时刻一路往后', () => {
    const bones = buildCampBuildSkeleton()
    for (let index = 1; index < bones.length; index++) {
      expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
    }
  })

  it('工地备料、施工各件与建成态本体都在一格内切圆里', () => {
    const bodies = [buildCampSiteGeometry().body, buildCampGeometry().parts.body]
    for (const bone of buildCampBuildSkeleton()) {
      if (bone.kind === 'parts') bodies.push(bone.parts.body)
    }
    const outside = bodies.filter(body => {
      const p = body.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        if (Math.hypot(p.getX(i), p.getZ(i)) > HEX_SIZE * Math.sqrt(3) / 2) return true
      }
      return false
    })
    expect(outside.map(body => body.name)).toEqual([])
  })

  it('基础营地落成、大营扩建起手和拆场还原时，帐篷、灯火、院树和旗都不跳变', () => {
    const base = buildCampBuildSkeleton()
    const upgrade = buildGrandCampBuildSkeleton()
    const finished = buildCampGeometry()
    const flags = (items: typeof finished.flags) => items.map(({ anchor, yaw, geometry }) => ({
      anchor, yaw,
      position: geometry.getAttribute('position').array,
      color: geometry.getAttribute('color').array,
      flex: geometry.getAttribute('flagFlex').array,
    }))
    for (const [bones, t] of [[base, 1], [upgrade, 0], [upgrade, 1 + TEAR_DOWN]] as const) {
      expect([visibleGeometry(bones, t), visibleTrees(bones, t), flags(visibleFlags(bones, t))])
        .toEqual([partsGeometryOf(finished.parts), finished.trees, flags(finished.flags)])
    }
  })

  it('大营的备料、栏杆和两院家当不越出相邻两格', () => {
    const bodies = [buildGrandCampFoundation().body, buildGrandCampSiteGeometry().body, buildGrandCampGeometry().parts.body]
    for (const bone of buildGrandCampBuildSkeleton()) {
      if (bone.kind === 'parts') bodies.push(bone.parts.body)
    }
    const outside = bodies.filter(body => {
      const p = body.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = Math.min(Math.abs(p.getX(i)), Math.abs(p.getX(i) - ANNEX_X))
        const z = Math.abs(p.getZ(i))
        if (Math.max(x, (x + z * Math.sqrt(3)) / 2) > HEX_SIZE * Math.sqrt(3) / 2) return true
      }
      return false
    })
    expect(outside.map(body => body.name)).toEqual([])
  })
})
