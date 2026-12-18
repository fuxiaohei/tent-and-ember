/**
 * 石院居所扩建骨架的特有节拍：起手 / 拆场接缝与居所同形，主格两顶帐篷全程不动。
 * 共性时间窗 / 落定 / 拆场 / 揭开线见 buildSkeletons.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { partsGeometryOf, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildResidenceGeometry } from '@src/game/models/buildings/residenceModel'
import { buildStoneResidenceBuildSkeleton } from '@src/game/models/buildings/stoneResidenceBuildModel'

function expectSameTrees(
  trees: ReturnType<typeof visibleTrees>,
  expected: readonly { readonly x: number; readonly z: number }[],
): void {
  expect(trees).toHaveLength(expected.length)
  for (const [index, tree] of trees.entries()) {
    expect(tree.x).toBeCloseTo(expected[index]!.x)
    expect(tree.z).toBeCloseTo(expected[index]!.z)
  }
}

describe('石院居所扩建骨架', () => {
  it('起手就是建成的居所：可见件、门洞暖光、火与树和居所建成态一致', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const residence = buildResidenceGeometry()
    expect(visibleGeometry(bones, 0)).toEqual(partsGeometryOf(residence.parts))
    expectSameTrees(visibleTrees(bones, 0), residence.trees)
  })

  it('拆场落定回到起手的居所：拆场段末尾与进度 0 同形', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const residence = buildResidenceGeometry()
    const seam = 1 + TEAR_DOWN
    expect(visibleGeometry(bones, seam)).toEqual(partsGeometryOf(residence.parts))
    expectSameTrees(visibleTrees(bones, seam), residence.trees)
  })

  it('主格两顶帐篷全程不动，新院两顶帐篷在铺布拍一起铺开', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
    expect(unfurl).toHaveLength(2)
    const at = unfurl[0]!.enter.at
    for (const bone of unfurl) {
      expect(bone.enter.at).toBe(at)
      expect(bone.enter.span).toBe(unfurl[0]!.enter.span)
    }
    const staticTents = bones.filter(
      (bone) =>
        bone.kind === 'parts' &&
        bone.enter.at === 0 &&
        bone.enter.until === undefined &&
        bone.parts.doorGlow !== undefined,
    )
    expect(staticTents).toHaveLength(2)
    for (const tent of staticTents) {
      for (const progress of [0, 0.5, 1]) {
        expect(bonePoseAt(tent.enter, progress).visible).toBe(true)
      }
    }
  })
})
