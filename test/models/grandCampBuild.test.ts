/**
 * 大营扩建骨架：时间窗全落在施工进度轴内（拆场段越过 1，进场可以落在那儿）——
 * 窗口越界的骨永远不会出现；退场落在进场之后；静件骨都得有本体，空几何那根骨就是白挂的。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { buildGrandCampBuildSkeleton } from '@src/game/models/buildings/grandCampBuildModel'
import { buildGrandCampGeometry } from '@src/game/models/buildings/grandCampModel'

describe('大营扩建骨架', () => {
  it('时间窗都在进度轴内，退场落在进场之后，静件骨都有本体', () => {
    const bones = buildGrandCampBuildSkeleton()
    expect(bones.length).toBeGreaterThan(20)
    for (const bone of bones) {
      const { at, span, until } = bone.enter
      expect(at).toBeGreaterThanOrEqual(0)
      expect(span).toBeGreaterThanOrEqual(0)
      // 只有起手件可以零时长；施工中的骨不许是不出现的空窗
      if (at > 0) expect(span).toBeGreaterThan(0)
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

  it('拆场按进场倒序收回：until 沿骨序递减，旧圆栏等扩建件清完再长回来', () => {
    const bones = buildGrandCampBuildSkeleton()
    const teardown = bones
      .filter((bone) => bone.enter.until !== undefined && bone.enter.until > 1)
      .map((bone) => bone.enter.until!)
    expect(teardown.length).toBeGreaterThan(0)
    for (let index = 1; index < teardown.length; index++) {
      expect(teardown[index]!).toBeLessThanOrEqual(teardown[index - 1]!)
    }
    const lastTear = Math.max(...teardown)
    const restored = bones.filter((bone) => bone.enter.at > 1)
    expect(restored.length).toBeGreaterThan(0)
    for (const bone of restored) {
      expect(bone.enter.at).toBeGreaterThan(lastTear)
    }
  })

  it('落定帧的可见件与建成态同形：本体与阴影顶点数一致', () => {
    const bones = buildGrandCampBuildSkeleton()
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
    const finished = buildGrandCampGeometry()
    expect(bodyCount).toBe(finished.parts.body.getAttribute('position').count)
    expect(shadowCount).toBe(finished.parts.shadow.getAttribute('position').count)
  })

  it('铺布骨的揭开线参数齐全：帆布在线下铺开，骨架在线上让位', () => {
    const bones = buildGrandCampBuildSkeleton()
    const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
    expect(unfurl.length).toBeGreaterThan(0)
    for (const bone of unfurl) {
      expect(bone.enter.reveal).toBe('below')
      expect(bone.enter.from).toBeDefined()
    }
    expect(bones.some((bone) => bone.enter.reveal === 'above')).toBe(true)
  })
})
