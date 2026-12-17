/**
 * 营地施工骨架：时间窗全落在施工进度轴内 —— 窗口越界的骨永远不会出现；
 * 每根静件骨都得有本体，空几何那根骨就是白挂的。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { buildCampBuildSkeleton } from '@src/game/models/buildings/campBuildModel'
import { buildCampGeometry } from '@src/game/models/buildings/campModel'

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

  it('落定帧的可见件与建成态同形：本体与阴影顶点数一致', () => {
    const bones = buildCampBuildSkeleton()
    const settled = bones.filter(
      (bone) =>
        bone.kind === 'parts' &&
        bonePoseAt(bone.enter, 1).visible &&
        // 骨架由揭开线裁掉，不算落定帧的可见件
        bone.enter.reveal !== 'above',
    )
    const bodyCount = settled.reduce(
      (total, bone) => total + (bone.kind === 'parts' ? bone.parts.body.getAttribute('position').count : 0),
      0,
    )
    const shadowCount = settled.reduce(
      (total, bone) => total + (bone.kind === 'parts' ? bone.parts.shadow.getAttribute('position').count : 0),
      0,
    )
    const finished = buildCampGeometry()
    expect(bodyCount).toBe(finished.parts.body.getAttribute('position').count)
    expect(shadowCount).toBe(finished.parts.shadow.getAttribute('position').count)
  })
})
