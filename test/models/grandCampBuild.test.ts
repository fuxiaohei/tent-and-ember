/**
 * 大营扩建骨架：时间窗全落在施工进度轴内（拆场段越过 1，进场可以落在那儿）——
 * 窗口越界的骨永远不会出现；退场落在进场之后；静件骨都得有本体，空几何那根骨就是白挂的。
 */
import { describe, expect, it } from 'vitest'
import { TEAR_DOWN } from '@src/game/core/buildMotion'
import { buildGrandCampBuildSkeleton } from '@src/game/models/buildings/grandCampBuildModel'

describe('大营扩建骨架', () => {
  it('时间窗都在进度轴内，退场落在进场之后，静件骨都有本体', () => {
    const bones = buildGrandCampBuildSkeleton()
    expect(bones.length).toBeGreaterThan(20)
    for (const bone of bones) {
      const { at, span, until } = bone.enter
      expect(at).toBeGreaterThanOrEqual(0)
      expect(span).toBeGreaterThanOrEqual(0)
      // 进场可以落在拆场段（长回来的旧栏），但不许越过拆场段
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
    const bones = buildGrandCampBuildSkeleton()
    for (let index = 1; index < bones.length; index++) {
      expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
    }
  })

  it('起手就是建成的营地：总有骨落在 0 且不退场，旧栏与拆场段长回来的栏配对闭合循环', () => {
    const bones = buildGrandCampBuildSkeleton()
    const settled = bones.filter((bone) => bone.enter.at === 0 && bone.enter.until === undefined)
    expect(settled.length).toBeGreaterThanOrEqual(6)
    // 循环闭合：长回来的旧栏（进场落在拆场段）必须在拆场段内落定，接回起手的营地
    const restored = bones.filter((bone) => bone.enter.at > 1)
    expect(restored.length).toBeGreaterThan(0)
    for (const bone of restored) {
      expect(bone.enter.at + bone.enter.span).toBeLessThanOrEqual(1 + TEAR_DOWN)
    }
  })
})
