/**
 * 大帐扩建骨架的特有节拍：起手 / 拆场接缝与大营同形，旧营火保留到落定才换成大篝火。
 * 共性时间窗 / 落定 / 拆场 / 揭开线见 buildSkeletons.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { TEAR_DOWN } from '@src/game/core/buildMotion'
import { partsGeometryOf, visibleFlags, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildGreatCampBuildSkeleton } from '@src/game/models/buildings/greatCampBuildModel'
import { buildGrandCampGeometry } from '@src/game/models/buildings/grandCampModel'
import { buildGreatCampGeometry } from '@src/game/models/buildings/greatCampModel'

describe('大帐扩建骨架', () => {
  it('起手就是建成的大营：可见件、旗与树和两格大营一致', () => {
    const bones = buildGreatCampBuildSkeleton()
    const grand = buildGrandCampGeometry()
    expect(visibleGeometry(bones, 0)).toEqual(partsGeometryOf(grand.parts))

    const flags = visibleFlags(bones, 0)
    expect(flags).toHaveLength(grand.flags.length)
    for (const [index, flag] of flags.entries()) {
      expect(flag.anchor.x).toBeCloseTo(grand.flags[index]!.anchor.x)
      expect(flag.anchor.z).toBeCloseTo(grand.flags[index]!.anchor.z)
    }
    const trees = visibleTrees(bones, 0)
    expect(trees).toHaveLength(grand.trees.length)
    for (const [index, tree] of trees.entries()) {
      expect(tree.x).toBeCloseTo(grand.trees[index]!.x)
      expect(tree.z).toBeCloseTo(grand.trees[index]!.z)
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
})
