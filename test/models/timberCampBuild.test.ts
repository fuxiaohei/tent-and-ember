/**
 * 林场扩建骨架的特有节拍：起手 / 拆场接缝与伐木场同形，旧主帐留到换布才退场。
 * 共性时间窗 / 落定 / 拆场 / 揭开线见 buildSkeletons.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { partsGeometryOf, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildLumberCampGeometry } from '@src/game/models/buildings/lumberCampModel'
import { buildTimberCampBuildSkeleton } from '@src/game/models/buildings/timberCampBuildModel'

describe('林场扩建骨架', () => {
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
