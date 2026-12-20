/**
 * 林场扩建骨架的特有节拍：起手 / 拆场接缝与伐木场同形，旧主帐留到换布才退场。
 * 共性时间窗 / 落定 / 拆场 / 揭开线见 buildSkeletons.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { HEX_SIZE } from '@src/game/core/hex/coords'
import { partsGeometryOf, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildLumberCampGeometry } from '@src/game/models/buildings/lumberCampModel'
import { buildLumberCampSiteGeometry } from '@src/game/models/buildings/lumberCampSiteModel'
import { buildLumberCampBuildSkeleton } from '@src/game/models/buildings/lumberCampBuildModel'
import { buildTimberCampGeometry } from '@src/game/models/buildings/timberCampModel'
import { buildTimberCampFoundation, buildTimberCampSiteGeometry } from '@src/game/models/buildings/timberCampSiteModel'
import { buildTimberCampBuildSkeleton } from '@src/game/models/buildings/timberCampBuildModel'
import { buildSawmillGeometry } from '@src/game/models/buildings/sawmillModel'
import { buildSawmillSiteGeometry } from '@src/game/models/buildings/sawmillSiteModel'
import { buildSawmillBuildSkeleton } from '@src/game/models/buildings/sawmillBuildModel'

describe('林场扩建骨架', () => {
  it('伐木场、林场和木材厂的成品、工地与施工件都不越出各自格位', () => {
    const half = HEX_SIZE * Math.sqrt(3) / 2
    const centers = (two: boolean) => two ? [[0, 0], [2 * half, 0]] as const : [[0, 0]] as const
    const outside = (body: { getAttribute: (name: string) => { count: number; getX(i: number): number; getZ(i: number): number } }, two: boolean) => {
      const p = body.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const ok = centers(two).some(([cx, cz]) => {
          const x = Math.abs(p.getX(i) - cx)
          const z = Math.abs(p.getZ(i) - cz)
          return Math.max(x, x / 2 + z * Math.sqrt(3) / 2) <= half
        })
        if (!ok) return true
      }
      return false
    }
    const partBodies = (bones: ReturnType<typeof buildLumberCampBuildSkeleton>) => bones.flatMap(bone =>
      bone.kind === 'parts' ? [bone.parts.body] : [])
    expect([
      ...[buildLumberCampGeometry().parts.body, buildLumberCampSiteGeometry().body,
        ...partBodies(buildLumberCampBuildSkeleton()), buildSawmillGeometry().parts.body,
        buildSawmillSiteGeometry().body, ...partBodies(buildSawmillBuildSkeleton())]
        .filter(body => outside(body, false)).map(body => body.name),
      ...[buildTimberCampGeometry().parts.body, buildTimberCampFoundation().body,
        buildTimberCampSiteGeometry().body, ...partBodies(buildTimberCampBuildSkeleton())]
        .filter(body => outside(body, true)).map(body => body.name),
    ]).toEqual([])
  })

  it('起手就是建成的伐木场：可见件、门洞暖光与树和伐木场建成态一致', () => {
    const bones = buildTimberCampBuildSkeleton()
    const lumber = buildLumberCampGeometry()
    expect(visibleGeometry(bones, 0)).toEqual(partsGeometryOf(lumber.parts))
    const trees = visibleTrees(bones, 0)
    expect(trees).toHaveLength(lumber.trees.length)
    for (const [index, tree] of trees.entries()) {
      expect(tree.x).toBeCloseTo(lumber.trees[index]!.x)
      expect(tree.z).toBeCloseTo(lumber.trees[index]!.z)
    }
  })

  it('拆场落定回到起手的伐木场：拆场段末尾与进度 0 同形', () => {
    const bones = buildTimberCampBuildSkeleton()
    const lumber = buildLumberCampGeometry()
    const seam = 1 + TEAR_DOWN
    expect(visibleGeometry(bones, seam)).toEqual(partsGeometryOf(lumber.parts))
    expect(visibleTrees(bones, seam)).toHaveLength(lumber.trees.length)
  })

  it('旧主帐留到换布起手才退场，新主帐从那一拍开始铺开', () => {
    const bones = buildTimberCampBuildSkeleton()
    const oldTent = bones.find(
      (bone) => bone.kind === 'parts' && bone.enter.at === 0 && bone.enter.until !== undefined,
    )
    expect(oldTent).toBeDefined()
    const unfurl = bones.find((bone) => bone.enter.kind === 'unfurl')
    expect(unfurl).toBeDefined()
    expect(oldTent!.enter.until).toBe(unfurl!.enter.at)
    expect(bonePoseAt(oldTent!.enter, unfurl!.enter.at - 0.01).visible).toBe(true)
    expect(bonePoseAt(oldTent!.enter, unfurl!.enter.at).visible).toBe(false)
  })
})
