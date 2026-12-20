/**
 * 石院居所扩建骨架的特有节拍：起手 / 拆场接缝与居所同形，主格两顶帐篷全程不动。
 * 共性时间窗 / 落定 / 拆场 / 揭开线见 buildSkeletons.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { bonePoseAt, TEAR_DOWN } from '@src/game/core/buildMotion'
import { partsGeometryOf, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { HEX_SIZE } from '@src/game/core/hex/coords'
import { buildResidenceGeometry, pushClotheslineCloths } from '@src/game/models/buildings/residenceModel'
import { buildResidenceSiteGeometry } from '@src/game/models/buildings/residenceSiteModel'
import { buildResidenceBuildSkeleton } from '@src/game/models/buildings/residenceBuildModel'
import { buildStoneResidenceGeometry, pushQuilts } from '@src/game/models/buildings/stoneResidenceModel'
import { buildStoneResidenceFoundation, buildStoneResidenceSiteGeometry } from '@src/game/models/buildings/stoneResidenceSiteModel'
import { buildingGeometryOf } from '@src/game/models/kit/geometry'
import { buildStoneResidenceBuildSkeleton } from '@src/game/models/buildings/stoneResidenceBuildModel'

function expectSameTrees(
  trees: ReturnType<typeof visibleTrees>,
  expected: readonly { readonly x: number; readonly z: number }[],
): void {
  expect(trees).toHaveLength(expected.length)
  for (const [index, tree] of trees.entries()) {
    expect(tree.x).toBeCloseTo(expected[index]!.x)
    expect(tree.z).toBeCloseTo(expected[index]!.z)
  }
}

describe('石院居所扩建骨架', () => {
  it('临时横杆、踏架与成品都收在居所内切圆或石院两格外沿内', () => {
    const half = HEX_SIZE * Math.sqrt(3) / 2
    const outside: string[] = []
    for (const [two, bodies, bones] of [
      [false, [buildResidenceGeometry().parts.body, buildResidenceSiteGeometry().body], buildResidenceBuildSkeleton()],
      [true, [buildStoneResidenceGeometry().parts.body, buildStoneResidenceSiteGeometry().body,
        buildStoneResidenceFoundation().body], buildStoneResidenceBuildSkeleton()],
    ] as const) {
      for (const body of [...bodies, ...bones.flatMap(bone => bone.kind === 'parts' ? [bone.parts.body] : [])]) {
        const p = body.getAttribute('position')
        for (let i = 0; i < p.count; i++) {
          const x = Math.abs(p.getX(i)), z = Math.abs(p.getZ(i))
          const dx = Math.min(x, Math.abs(p.getX(i) - 2 * half))
          const extent = two ? Math.max(dx, (dx + Math.sqrt(3) * z) / 2) : Math.hypot(x, z)
          if (extent <= half) continue
          outside.push(body.name)
          break
        }
      }
    }
    expect(outside).toEqual([])
  })

  it('晾衣和被面顶沿固定，下摆随风动，折脊接缝两侧不分离', () => {
    for (const draw of [pushClotheslineCloths, pushQuilts]) {
      const p: number[] = [], c: number[] = []
      const ranges = draw(p, c)
      const flex = buildingGeometryOf(p, c, 'cloth', ranges).getAttribute('flagFlex')
      const seen = new Map<string, number>()
      const seams: string[] = []
      for (const { start, end } of ranges) {
        let top = -Infinity, bottom = Infinity
        for (let i = start; i < end; i++) {
          const key = p.slice(3 * i, 3 * i + 3).join(',')
          if (seen.has(key) && seen.get(key) !== flex.getX(i)) seams.push(key)
          seen.set(key, flex.getX(i))
          top = Math.max(top, p[3 * i + 1]!)
          bottom = Math.min(bottom, p[3 * i + 1]!)
        }
        for (let i = start; i < end; i++) {
          if (p[3 * i + 1] === top) expect(flex.getX(i)).toBe(0)
          if (p[3 * i + 1] === bottom) expect(flex.getX(i)).toBeGreaterThan(0.7)
        }
      }
      expect(seen.size).toBeGreaterThan(0)
      expect(seams).toEqual([])
    }
  })

  it('起手就是建成的居所：可见件、门洞暖光、火与树和居所建成态一致', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const residence = buildResidenceGeometry()
    expect(visibleGeometry(bones, 0)).toEqual(partsGeometryOf(residence.parts))
    expectSameTrees(visibleTrees(bones, 0), residence.trees)
  })

  it('拆场落定回到起手的居所：拆场段末尾与进度 0 同形', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const residence = buildResidenceGeometry()
    const seam = 1 + TEAR_DOWN
    expect(visibleGeometry(bones, seam)).toEqual(partsGeometryOf(residence.parts))
    expectSameTrees(visibleTrees(bones, seam), residence.trees)
  })

  it('主格两顶帐篷全程不动，新院两顶帐篷在铺布拍一起铺开', () => {
    const bones = buildStoneResidenceBuildSkeleton()
    const unfurl = bones.filter((bone) => bone.enter.kind === 'unfurl')
    expect(unfurl).toHaveLength(2)
    const at = unfurl[0]!.enter.at
    for (const bone of unfurl) {
      expect(bone.enter.at).toBe(at)
      expect(bone.enter.span).toBe(unfurl[0]!.enter.span)
    }
    const staticTents = bones.filter(
      (bone) =>
        bone.kind === 'parts' &&
        bone.enter.at === 0 &&
        bone.enter.until === undefined &&
        bone.parts.doorGlow !== undefined,
    )
    expect(staticTents).toHaveLength(2)
    for (const tent of staticTents) {
      for (const progress of [0, 0.5, 1]) {
        expect(bonePoseAt(tent.enter, progress).visible).toBe(true)
      }
    }
  })
})
