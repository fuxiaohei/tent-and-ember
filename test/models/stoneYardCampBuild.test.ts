/**
 * 石料场扩建骨架的特有节拍：起手 / 拆场接缝与采石场同形，旧主帐留到换布才退场。
 * 共性时间窗 / 落定 / 拆场 / 揭开线见 buildSkeletons.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { HEX_SIZE } from '@src/game/core/hex/coords'
import { outsideTiles, partsGeometryOf, visibleFlags, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildQuarryGeometry } from '@src/game/models/buildings/quarryModel'
import { buildStoneYardBuildSkeleton } from '@src/game/models/buildings/stoneYardBuildModel'
import { buildStoneYardGeometry } from '@src/game/models/buildings/stoneYardModel'
import { buildStoneYardFoundation, buildStoneYardSiteGeometry } from '@src/game/models/buildings/stoneYardSiteModel'

const parts = buildStoneYardBuildSkeleton().filter(bone => bone.kind === 'parts')

function outsideTwoTiles(two: Parameters<typeof outsideTiles>[0]): string[] {
  const half = HEX_SIZE * Math.sqrt(3) / 2
  return outsideTiles(two, [[0, 0], [2 * half, 0]])
}

describe('石料场扩建骨架', () => {
  it('吊石升起时，吊索上端贴着滑轮、下端跟着石顶绳结', () => {
    const cable = parts.find(bone => bone.enter.cable)!
    const load = parts.find(bone => bone.enter.kind === 'lift' && !bone.enter.cable)!
    const rope = cable.parts.body.getAttribute('position')
    const stone = load.parts.body.getAttribute('position')
    const ys = (attr: typeof rope) => Array.from({ length: attr.count }, (_, i) => attr.getY(i))
    const ropeTop = Math.max(...ys(rope)), ropeBottom = Math.min(...ys(rope))
    const knot = Math.max(...ys(stone))
    for (const t of [0, 0.25, 0.5, 1]) {
      const progress = load.enter.at + load.enter.span * t
      const ropePose = bonePoseAt(cable.enter, progress)
      const stonePose = bonePoseAt(load.enter, progress)
      expect(ropePose.visible && stonePose.visible).toBe(true)
      const bottom = ropeBottom * ropePose.scaleY + ropePose.lift
      expect(ropeTop * ropePose.scaleY + ropePose.lift).toBeCloseTo(ropeTop, 5)
      expect(bottom).toBeCloseTo(ropeBottom + stonePose.lift, 4)
      expect(bottom).toBeLessThanOrEqual(knot + stonePose.lift + 0.001)
      expect(bottom).toBeGreaterThan(knot + stonePose.lift - 0.02)
    }
  })

  it('成品、工地、地基与全部施工件连同阴影都在两格六边形内', () => {
    expect(outsideTwoTiles([
      buildStoneYardGeometry().parts, buildStoneYardFoundation(), buildStoneYardSiteGeometry(),
      ...parts.map(bone => bone.parts),
    ])).toEqual([])
  })

  it('起手就是建成的采石场：可见件、门洞暖光与树和采石场建成态一致', () => {
    const bones = buildStoneYardBuildSkeleton()
    const quarry = buildQuarryGeometry()
    expect(visibleGeometry(bones, 0)).toEqual(partsGeometryOf(quarry.parts))
    const trees = visibleTrees(bones, 0)
    expect(trees).toHaveLength(quarry.trees.length)
    for (const [index, tree] of trees.entries()) {
      expect(tree.x).toBeCloseTo(quarry.trees[index]!.x)
      expect(tree.z).toBeCloseTo(quarry.trees[index]!.z)
    }
    expect(visibleFlags(bones, 0)).toEqual([])
  })

  it('拆场落定回到起手的采石场：拆场段末尾与进度 0 同形', () => {
    const bones = buildStoneYardBuildSkeleton()
    const quarry = buildQuarryGeometry()
    const seam = 1 + TEAR_DOWN
    expect(visibleGeometry(bones, seam)).toEqual(partsGeometryOf(quarry.parts))
    expect(visibleTrees(bones, seam)).toHaveLength(quarry.trees.length)
    expect(visibleFlags(bones, seam)).toEqual([])
    expect(visibleFlags(bones, 1)).toHaveLength(1)
  })

  it('旧主帐留到换布起手才退场，新主帐从那一拍开始铺开', () => {
    const bones = buildStoneYardBuildSkeleton()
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
})
