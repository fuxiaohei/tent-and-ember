/**
 * 居所施工骨架：时间窗全落在施工进度轴内 —— 窗口越界的骨永远不会出现；
 * 落定帧与建成态同形（含门洞暖光、火焰、光池与三棵松），拆场按进场倒序收回，拆完回到空场。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import type { BuildBone } from '@src/game/models/types'
import { buildResidenceBuildSkeleton } from '@src/game/models/buildings/residenceBuildModel'
import { buildResidenceGeometry } from '@src/game/models/buildings/residenceModel'

/** 进度那一刻可见的件（揭开线裁掉的骨架不计）合出的几何量 */
function visibleGeometry(bones: readonly BuildBone[], progress: number) {
  const counts = { body: 0, shadow: 0, doorGlow: 0, flame: 0, glow: 0 }
  for (const bone of bones) {
    if (bone.kind !== 'parts') continue
    if (!bonePoseAt(bone.enter, progress).visible) continue
    if (bone.enter.reveal === 'above') continue
    counts.body += bone.parts.body.getAttribute('position').count
    counts.shadow += bone.parts.shadow.getAttribute('position').count
    counts.doorGlow += bone.parts.doorGlow?.getAttribute('position').count ?? 0
    counts.flame += bone.parts.flame?.getAttribute('position').count ?? 0
    counts.glow += bone.parts.glow?.getAttribute('position').count ?? 0
  }
  return counts
}

function visibleTrees(bones: readonly BuildBone[], progress: number) {
  return bones
    .filter((bone) => bone.kind === 'trees' && bonePoseAt(bone.enter, progress).visible)
    .flatMap((bone) => (bone.kind === 'trees' ? bone.trees : []))
}

describe('居所施工骨架', () => {
  it('时间窗都在进度轴内，退场落在进场之后，静件骨都有本体', () => {
    const bones = buildResidenceBuildSkeleton()
    expect(bones.length).toBeGreaterThan(35)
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
    const bones = buildResidenceBuildSkeleton()
    for (let index = 1; index < bones.length; index++) {
      expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
    }
  })

  it('落定帧就是建成的居所：可见件、门洞暖光、火与树和建成态一致', () => {
    const bones = buildResidenceBuildSkeleton()
    const finished = buildResidenceGeometry()
    expect(visibleGeometry(bones, 1)).toEqual({
      body: finished.parts.body.getAttribute('position').count,
      shadow: finished.parts.shadow.getAttribute('position').count,
      doorGlow: finished.parts.doorGlow!.getAttribute('position').count,
      flame: finished.parts.flame!.getAttribute('position').count,
      glow: finished.parts.glow!.getAttribute('position').count,
    })
    const trees = visibleTrees(bones, 1)
    expect(trees).toHaveLength(finished.trees.length)
    for (const [index, tree] of trees.entries()) {
      expect(tree.x).toBeCloseTo(finished.trees[index]!.x)
      expect(tree.z).toBeCloseTo(finished.trees[index]!.z)
    }
  })

  it('拆场按进场倒序收回：until 沿骨序递减，拆完回到空场接下一轮', () => {
    const bones = buildResidenceBuildSkeleton()
    const teardown = bones
      .filter((bone) => bone.enter.until !== undefined && bone.enter.until > 1)
      .map((bone) => bone.enter.until!)
    expect(teardown.length).toBeGreaterThan(15)
    for (let index = 1; index < teardown.length; index++) {
      expect(teardown[index]!).toBeLessThanOrEqual(teardown[index - 1]!)
    }
    const seam = 1 + TEAR_DOWN
    for (const bone of bones) {
      expect(bonePoseAt(bone.enter, seam).visible).toBe(false)
    }
  })

  it('铺布骨的揭开线参数齐全：两顶帐篷的帆布都在线下铺开，骨架在线上让位', () => {
    const bones = buildResidenceBuildSkeleton()
    const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
    expect(unfurl).toHaveLength(2)
    for (const bone of unfurl) {
      expect(bone.enter.reveal).toBe('below')
      expect(bone.enter.from).toBeDefined()
    }
    expect(bones.filter((bone) => bone.enter.reveal === 'above')).toHaveLength(2)
  })
})
