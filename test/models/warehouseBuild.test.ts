import { describe, expect, it } from 'vitest'
import { bonePoseAt } from '@src/game/core/buildMotion'
import { outsideTile } from './buildSkeletonCheck'
import { buildWarehouseBuildSkeleton } from '@src/game/models/buildings/warehouseBuildModel'
import { buildWarehouseGeometry } from '@src/game/models/buildings/warehouseModel'
import { buildWarehouseSiteGeometry } from '@src/game/models/buildings/warehouseSiteModel'

const parts = buildWarehouseBuildSkeleton().filter(bone => bone.kind === 'parts')

describe('仓库施工', () => {
  it('吊箱起步、半途和落定时，吊索始终接着滑轮和箱顶的绳结', () => {
    const cable = parts.find(bone => bone.enter.cable)!
    const load = parts.find(bone => bone.enter.kind === 'lift' && !bone.enter.cable)!
    const rope = cable.parts.body.getAttribute('position')
    const sling = load.parts.body.getAttribute('position')
    const heights = Array.from({ length: rope.count }, (_, i) => rope.getY(i))
    const top = Math.max(...heights), bottom = Math.min(...heights)
    const knot = Math.max(...Array.from({ length: sling.count }, (_, i) => sling.getY(i)))
    for (const t of [0, 0.25, 0.5, 1]) {
      const progress = load.enter.at + load.enter.span * t
      const pose = bonePoseAt(cable.enter, progress)
      const cargo = bonePoseAt(load.enter, progress)
      expect(pose.visible && cargo.visible).toBe(true)
      expect(top * pose.scaleY + pose.lift).toBeCloseTo(top, 5)
      // 斜吊索的端面有半径，最高点略高于绳结中心。
      expect(bottom * pose.scaleY + pose.lift).toBeCloseTo(knot + cargo.lift, 2)
    }
  })

  it('成品、工地和每个施工件连同阴影均收在单格内切圆内', () => {
    expect(outsideTile([buildWarehouseGeometry().parts, buildWarehouseSiteGeometry(), ...parts.map(bone => bone.parts)])).toEqual([])
  })
})
