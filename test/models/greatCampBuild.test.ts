/**
 * 大帐扩建骨架的特有节拍：起手 / 拆场接缝与大营同形，旧营火保留到落定才换成大篝火。
 * 共性时间窗 / 落定 / 拆场 / 揭开线见 buildSkeletons.test.ts。
 */
import { describe, expect, it } from 'vitest'
import { TEAR_DOWN } from '@src/game/core/buildMotion'
import { HEX_SIZE } from '@src/game/core/hex/coords'
import { buildGreatCampFoundation, buildGreatCampSiteGeometry } from '@src/game/models/buildings/greatCampSiteModel'
import { BASE_Y } from '@src/game/models/kit/palette'
import { CLOTHESLINE } from '@src/game/models/buildings/greatCampStyle'
import { partsGeometryOf, visibleFlags, visibleGeometry, visibleTrees } from './buildSkeletonCheck'
import { buildGreatCampBuildSkeleton } from '@src/game/models/buildings/greatCampBuildModel'
import { buildGrandCampGeometry } from '@src/game/models/buildings/grandCampModel'
import { buildGreatCampGeometry } from '@src/game/models/buildings/greatCampModel'

describe('大帐扩建骨架', () => {
  it('三格外沿收住放线桩、工地备料、施工各件与成品', () => {
    const bodies = [buildGreatCampFoundation().body, buildGreatCampSiteGeometry().body, buildGreatCampGeometry().parts.body]
    for (const bone of buildGreatCampBuildSkeleton()) {
      if (bone.kind === 'parts') bodies.push(bone.parts.body)
    }
    const half = HEX_SIZE * Math.sqrt(3) / 2
    const centers = [[0, 0], [2 * half, 0], [half, 1.5 * HEX_SIZE]] as const
    const outside = bodies.filter(body => {
      const p = body.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const inside = centers.some(([cx, cz]) => {
          const x = Math.abs(p.getX(i) - cx)
          const z = Math.abs(p.getZ(i) - cz)
          return Math.max(x, (x + z * Math.sqrt(3)) / 2) <= half
        })
        if (!inside) return true
      }
      return false
    })
    expect(outside.map(body => body.name)).toEqual([])
  })

  it('三条织巾顶沿贴着斜绳，风只吹动下摆', () => {
    const { ax, az, bx, bz, height, strips } = CLOTHESLINE
    const body = buildGreatCampGeometry().parts.body
    const p = body.getAttribute('position')
    const flex = body.getAttribute('flagFlex')
    for (const t of strips) {
      const middle = ax + (bx - ax) * t
      const half = (bx - ax) * (strips[1] - strips[0]) / 2
      const pinned: number[] = []
      let free = false
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i)
        if (Math.abs(x - middle) >= half) continue
        const lineZ = az + (bz - az) * (x - ax) / (bx - ax)
        const gap = Math.abs(p.getZ(i) - lineZ)
        if (gap < 1e-6 && Math.abs(p.getY(i) - BASE_Y - height) < 1e-6 && flex.getX(i) === 0) pinned.push(x)
        if (gap < 0.05 && flex.getX(i) > 0.7) free = true
      }
      expect([Math.min(...pinned) < middle - 0.04, Math.max(...pinned) > middle + 0.04, free]).toEqual([true, true, true])
    }
  })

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
