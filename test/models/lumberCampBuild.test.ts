/**
 * 伐木场施工骨架：时间窗全落在施工进度轴内 —— 窗口越界的骨永远不会出现；
 * 落定帧与建成态同形，拆场按进场倒序收回，拆完回到空场接下一轮放线。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { buildLumberCampBuildSkeleton } from '@src/game/models/buildings/lumberCampBuildModel'
import { buildLumberCampGeometry } from '@src/game/models/buildings/lumberCampModel'

describe('伐木场施工骨架', () => {
  it('时间窗都在进度轴内，退场落在进场之后，静件骨都有本体', () => {
    const bones = buildLumberCampBuildSkeleton()
    expect(bones.length).toBeGreaterThan(40)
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

  it('骨按施工顺序排：起手时刻一路往后', () => {
    const bones = buildLumberCampBuildSkeleton()
    for (let index = 1; index < bones.length; index++) {
      expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
    }
  })

  it('落定帧的可见件与建成态同形：本体 / 阴影 / 门洞暖光与树一致', () => {
    const bones = buildLumberCampBuildSkeleton()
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
    const doorGlowCount = settled.reduce(
      (total, bone) =>
        total + (bone.kind === 'parts' ? (bone.parts.doorGlow?.getAttribute('position').count ?? 0) : 0),
      0,
    )
    const trees = bones
      .filter((bone) => bone.kind === 'trees' && bonePoseAt(bone.enter, 1).visible)
      .flatMap((bone) => (bone.kind === 'trees' ? bone.trees : []))
    const finished = buildLumberCampGeometry()
    expect({
      body: bodyCount,
      shadow: shadowCount,
      doorGlow: doorGlowCount,
      trees: trees.map((tree) => [tree.x, tree.z]),
    }).toEqual({
      body: finished.parts.body.getAttribute('position').count,
      shadow: finished.parts.shadow.getAttribute('position').count,
      doorGlow: finished.parts.doorGlow!.getAttribute('position').count,
      trees: finished.trees.map((tree) => [tree.x, tree.z]),
    })
  })

  it('拆场按进场倒序收回：until 沿骨序递减，拆完回到空场接下一轮', () => {
    const bones = buildLumberCampBuildSkeleton()
    const teardown = bones
      .filter((bone) => bone.enter.until !== undefined && bone.enter.until > 1)
      .map((bone) => bone.enter.until!)
    expect(teardown.length).toBeGreaterThan(30)
    for (let index = 1; index < teardown.length; index++) {
      expect(teardown[index]!).toBeLessThanOrEqual(teardown[index - 1]!)
    }
    const seam = 1 + TEAR_DOWN
    for (const bone of bones) {
      expect(bonePoseAt(bone.enter, seam).visible).toBe(false)
    }
  })

  it('铺布骨的揭开线参数齐全：帆布在线下铺开，骨架在线上让位', () => {
    const bones = buildLumberCampBuildSkeleton()
    const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
    expect(unfurl).toHaveLength(1)
    expect(unfurl[0]!.enter.reveal).toBe('below')
    expect(unfurl[0]!.enter.from).toBeDefined()
    expect(bones.some((bone) => bone.enter.reveal === 'above')).toBe(true)
  })
})
