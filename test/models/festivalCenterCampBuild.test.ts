/**
 * 节庆布场骨架：时间窗全落在布场进度轴内 —— 窗口越界的骨永远不会出现；
 * 落定帧与建成态同形（含暖光核、地面光池与七面旗），拆场按进场倒序收回，拆完回到空场。
 * 节庆中心没有帐篷帆布，所以不铺布、不开揭开线。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { partsGeometryOf, visibleFlags, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildFestivalCenterBuildSkeleton } from '@src/game/models/buildings/festivalCenterBuildModel'
import { buildFestivalCenterGeometry } from '@src/game/models/buildings/festivalCenterModel'

describe('节庆布场骨架', () => {
  it('时间窗都在进度轴内，退场落在进场之后，件骨都有本体', () => {
    const bones = buildFestivalCenterBuildSkeleton()
    expect(bones.length).toBeGreaterThan(25)
    for (const bone of bones) {
      const { at, span, until } = bone.enter
      expect(at).toBeGreaterThanOrEqual(0)
      expect(span).toBeGreaterThan(0)
      expect(at + span).toBeLessThanOrEqual(1 + TEAR_DOWN)
      if (until !== undefined) {
        expect(until).toBeGreaterThan(at)
        expect(until).toBeLessThanOrEqual(1 + TEAR_DOWN)
      }
      if (bone.kind !== 'parts') continue
      expect(bone.parts.body.getAttribute('position').count).toBeGreaterThan(0)
    }
  })

  it('骨按布场顺序排：起手时刻一路往后', () => {
    const bones = buildFestivalCenterBuildSkeleton()
    for (let index = 1; index < bones.length; index++) {
      expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
    }
  })

  it('落定帧就是建成的节庆中心：可见件、暖光、光池与旗和建成态一致', () => {
    const bones = buildFestivalCenterBuildSkeleton()
    const finished = buildFestivalCenterGeometry()
    expect(visibleGeometry(bones, 1)).toEqual(partsGeometryOf(finished.parts))
    const flags = visibleFlags(bones, 1)
    expect(flags).toHaveLength(finished.flags.length)
    for (const [index, flag] of flags.entries()) {
      expect(flag.anchor.x).toBeCloseTo(finished.flags[index]!.anchor.x)
      expect(flag.anchor.z).toBeCloseTo(finished.flags[index]!.anchor.z)
    }
    expect(visibleTrees(bones, 1)).toHaveLength(finished.trees.length)
  })

  it('拆场按进场倒序收回：until 沿骨序递减，拆完回到空场接下一轮', () => {
    const bones = buildFestivalCenterBuildSkeleton()
    const teardown = bones
      .filter((bone) => bone.enter.until !== undefined && bone.enter.until > 1)
      .map((bone) => bone.enter.until!)
    expect(teardown.length).toBeGreaterThan(25)
    for (let index = 1; index < teardown.length; index++) {
      expect(teardown[index]!).toBeLessThanOrEqual(teardown[index - 1]!)
    }
    const seam = 1 + TEAR_DOWN
    for (const bone of bones) {
      expect(bonePoseAt(bone.enter, seam).visible).toBe(false)
    }
  })

  it('七面旗在末拍升起，全场没有帐篷铺布骨', () => {
    const bones = buildFestivalCenterBuildSkeleton()
    const flags = bones.filter((bone) => bone.kind === 'flag')
    expect(flags).toHaveLength(7)
    for (const bone of flags) {
      expect(bone.enter.at).toBeGreaterThanOrEqual(0.85)
      expect(bone.enter.kind).toBe('lift')
    }
    expect(bones.some((bone) => bone.enter.kind === 'unfurl')).toBe(false)
    expect(bones.some((bone) => bone.enter.reveal !== undefined)).toBe(false)
  })
})
