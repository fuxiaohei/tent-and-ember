/**
 * 林场扩建骨架：从建成的伐木场拆旧扩成两格，再按拆场倒序收回、旧主帐长回来。
 * 守卫重点：时间窗与拆场顺序、起手 / 落定 / 接缝与建成态同形、旧帐留到换布才退场。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { partsGeometryOf, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildLumberCampGeometry } from '@src/game/models/buildings/lumberCampModel'
import { buildTimberCampBuildSkeleton } from '@src/game/models/buildings/timberCampBuildModel'
import { buildTimberCampGeometry } from '@src/game/models/buildings/timberCampModel'

describe('林场扩建骨架', () => {
  it('时间窗都在进度轴内，退场落在进场之后，骨都有本体', () => {
    const bones = buildTimberCampBuildSkeleton()
    expect(bones.length).toBeGreaterThan(40)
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
    const bones = buildTimberCampBuildSkeleton()
    for (let index = 1; index < bones.length; index++) {
      expect(bones[index]!.enter.at).toBeGreaterThanOrEqual(bones[index - 1]!.enter.at)
    }
  })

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

  it('落定帧就是建成的林场：可见件、门洞暖光与树和林场建成态一致', () => {
    const bones = buildTimberCampBuildSkeleton()
    const timber = buildTimberCampGeometry()
    expect(visibleGeometry(bones, 1)).toEqual(partsGeometryOf(timber.parts))
    const trees = visibleTrees(bones, 1)
    expect(trees).toHaveLength(timber.trees.length)
    for (const [index, tree] of trees.entries()) {
      expect(tree.x).toBeCloseTo(timber.trees[index]!.x)
      expect(tree.z).toBeCloseTo(timber.trees[index]!.z)
    }
  })

  it('拆场按进场倒序收回：until 沿骨序递减，旧主帐等新院清完再长回来', () => {
    const bones = buildTimberCampBuildSkeleton()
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

  it('铺布骨的揭开线参数齐全：帆布在线下铺开，骨架在线上让位', () => {
    const bones = buildTimberCampBuildSkeleton()
    const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
    expect(unfurl).toHaveLength(1)
    expect(unfurl[0]!.enter.reveal).toBe('below')
    expect(unfurl[0]!.enter.from).toBeDefined()
    expect(bones.some((bone) => bone.enter.reveal === 'above')).toBe(true)
  })
})
