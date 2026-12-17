/**
 * 大帐扩建骨架：从建成的大营拆旧扩成三格，再按拆场倒序回补回大营。
 * 守卫重点：时间窗与拆场顺序、起手 / 落定帧与建成态同形、循环接缝不叠件。
 */
import { describe, expect, it } from 'vitest'
import { TEAR_DOWN } from '@src/game/core/buildMotion'
import { partsGeometryOf, visibleFlags, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildGreatCampBuildSkeleton } from '@src/game/models/buildings/greatCampBuildModel'
import { buildGrandCampGeometry } from '@src/game/models/buildings/grandCampModel'
import { buildGreatCampGeometry } from '@src/game/models/buildings/greatCampModel'

describe('大帐扩建骨架', () => {
  it('时间窗都在进度轴内，退场落在进场之后，骨都有本体', () => {
    const bones = buildGreatCampBuildSkeleton()
    expect(bones.length).toBeGreaterThan(60)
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
    const bones = buildGreatCampBuildSkeleton()
    for (let index = 1; index < bones.length; index++) {
      expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
    }
  })

  it('拆场按进场倒序收回：until 沿骨序递减，旧大营等新三格清完再长回来', () => {
    const bones = buildGreatCampBuildSkeleton()
    const teardown = bones
      .filter((bone) => bone.enter.until !== undefined && bone.enter.until > 1)
      .map((bone) => bone.enter.until!)
    expect(teardown.length).toBeGreaterThan(20)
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

  it('起手就是建成的大营：可见件、旗与树和两格大营一致', () => {
    const bones = buildGreatCampBuildSkeleton()
    const grand = buildGrandCampGeometry()
    expect(visibleGeometry(bones, 0)).toEqual(partsGeometryOf(grand.parts))

    const flags = visibleFlags(bones, 0)
    expect(flags).toHaveLength(grand.flags.length)
    for (const [index, flag] of flags.entries()) {
      expect(flag!.anchor.x).toBeCloseTo(grand.flags[index]!.anchor.x)
      expect(flag!.anchor.z).toBeCloseTo(grand.flags[index]!.anchor.z)
    }
    const trees = visibleTrees(bones, 0)
    expect(trees).toHaveLength(grand.trees.length)
    for (const [index, tree] of trees.entries()) {
      expect(tree.x).toBeCloseTo(grand.trees[index]!.x)
      expect(tree.z).toBeCloseTo(grand.trees[index]!.z)
    }
  })

  it('落定帧就是建成的大帐：可见件、旗与树和三格建成态一致', () => {
    const bones = buildGreatCampBuildSkeleton()
    const great = buildGreatCampGeometry()
    expect(visibleGeometry(bones, 1)).toEqual(partsGeometryOf(great.parts))

    const flags = visibleFlags(bones, 1)
    expect(flags).toHaveLength(great.flags.length)
    for (const [index, flag] of flags.entries()) {
      expect(flag!.anchor.x).toBeCloseTo(great.flags[index]!.anchor.x)
      expect(flag!.anchor.z).toBeCloseTo(great.flags[index]!.anchor.z)
    }
    const trees = visibleTrees(bones, 1)
    expect(trees).toHaveLength(great.trees.length)
    for (const [index, tree] of trees.entries()) {
      expect(tree.x).toBeCloseTo(great.trees[index]!.x)
      expect(tree.z).toBeCloseTo(great.trees[index]!.z)
    }
  })

  it('拆场落定回到起手的大营：拆场段末尾与进度 0 同形', () => {
    const bones = buildGreatCampBuildSkeleton()
    const grand = buildGrandCampGeometry()
    const seam = 1 + TEAR_DOWN
    expect(visibleGeometry(bones, seam)).toEqual(partsGeometryOf(grand.parts))
    expect(visibleFlags(bones, seam)).toHaveLength(grand.flags.length)
    const seamTrees = visibleTrees(bones, seam)
    expect(seamTrees).toHaveLength(grand.trees.length)
    for (const [index, tree] of seamTrees.entries()) {
      expect(tree.x).toBeCloseTo(grand.trees[index]!.x)
      expect(tree.z).toBeCloseTo(grand.trees[index]!.z)
    }
  })

  it('旧营火保留到大篝火接替：进度 0.5 还是旧火的火焰，落定帧只剩大篝火', () => {
    const bones = buildGreatCampBuildSkeleton()
    const grand = buildGrandCampGeometry()
    const great = buildGreatCampGeometry()
    expect(visibleGeometry(bones, 0.5).flame).toEqual(partsGeometryOf(grand.parts).flame)
    expect(visibleGeometry(bones, 1).flame).toEqual(partsGeometryOf(great.parts).flame)
  })

  it('铺布骨的揭开线参数齐全：帆布在线下铺开，骨架在线上让位', () => {
    const bones = buildGreatCampBuildSkeleton()
    const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
    expect(unfurl.length).toBeGreaterThanOrEqual(6)
    for (const bone of unfurl) {
      expect(bone.enter.reveal).toBe('below')
      expect(bone.enter.from).toBeDefined()
      // 同一轮铺布：共用的揭开线按同一条时间窗往上扫
      expect(bone.enter.at).toBe(unfurl[0]!.enter.at)
      expect(bone.enter.span).toBe(unfurl[0]!.enter.span)
    }
    expect(bones.filter((bone) => bone.enter.reveal === 'above').length).toBe(4)
  })
})
