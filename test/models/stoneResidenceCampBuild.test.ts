/**
 * 石院居所扩建骨架：从建成的居所拆旧扩成两格，再按拆场倒序收回、旧木栏长回来。
 * 守卫重点：时间窗与拆场顺序、起手 / 落定 / 接缝与建成态同形、主格两顶帐篷全程不动。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { partsGeometryOf, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildResidenceGeometry } from '@src/game/models/buildings/residenceModel'
import { buildStoneResidenceBuildSkeleton } from '@src/game/models/buildings/stoneResidenceBuildModel'
import { buildStoneResidenceGeometry } from '@src/game/models/buildings/stoneResidenceModel'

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
  it('时间窗都在进度轴内，退场落在进场之后，骨都有本体', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    expect(bones.length).toBeGreaterThan(50)
    for (const bone of bones) {
      const { at, span, until } = bone.enter
      expect(at).toBeGreaterThanOrEqual(0)
      expect(span).toBeGreaterThanOrEqual(0)
      // 只有起手件可以零时长；施工中的骨不许是不出现的空窗
      if (at > 0) expect(span).toBeGreaterThan(0)
      expect(at + span).toBeLessThanOrEqual(1 + TEAR_DOWN)
      if (until !== undefined) {
        expect(until).toBeGreaterThan(at)
        expect(until).toBeLessThanOrEqual(1 + TEAR_DOWN)
      }
      if (bone.kind !== 'parts') continue
      expect(bone.parts.body.getAttribute('position').count).toBeGreaterThan(0)
    }
  })

  it('骨按施工顺序排：起手时刻一路往后', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    for (let index = 1; index < bones.length; index++) {
      expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
    }
  })

  it('起手就是建成的居所：可见件、门洞暖光、火与树和居所建成态一致', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const residence = buildResidenceGeometry()
    expect(visibleGeometry(bones, 0)).toEqual(partsGeometryOf(residence.parts))
    expectSameTrees(visibleTrees(bones, 0), residence.trees)
  })

  it('落定帧就是建成的石院居所：可见件、门洞暖光、火与树和建成态一致', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const finished = buildStoneResidenceGeometry()
    expect(visibleGeometry(bones, 1)).toEqual(partsGeometryOf(finished.parts))
    expectSameTrees(visibleTrees(bones, 1), finished.trees)
  })

  it('拆场按进场倒序收回：until 沿骨序递减，旧木栏等新院清完再长回来', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const teardown = bones
      .filter((bone) => bone.enter.until !== undefined && bone.enter.until > 1)
      .map((bone) => bone.enter.until!)
    expect(teardown.length).toBeGreaterThan(40)
    for (let index = 1; index < teardown.length; index++) {
      expect(teardown[index]!).toBeLessThanOrEqual(teardown[index - 1]!)
    }
    const lastTear = Math.max(...teardown)
    const restored = bones.filter((bone) => bone.enter.at > 1)
    expect(restored.length).toBeGreaterThan(0)
    for (const bone of restored) {
      expect(bone.enter.at).toBeGreaterThan(lastTear)
      expect(bone.enter.at + bone.enter.span).toBeLessThanOrEqual(1 + TEAR_DOWN)
    }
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

  it('铺布骨的揭开线参数齐全：帆布在线下铺开，骨架在线上让位', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
    for (const bone of unfurl) {
      expect(bone.enter.reveal).toBe('below')
      expect(bone.enter.from).toBeDefined()
    }
    expect(bones.some((bone) => bone.enter.reveal === 'above')).toBe(true)
  })
})
