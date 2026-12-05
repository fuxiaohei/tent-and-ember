import { describe, expect, it } from 'vitest'
import { uniform } from 'three/tsl'
import { mountSmoke, stepSmoke } from '@src/game/render/smokeMaterial'
import { buildSmokehouseGeometry } from '@src/game/models/buildings/smokehouseModel'
import { buildSmokehouseSiteGeometry } from '@src/game/models/buildings/smokehouseSiteModel'

describe('熏鱼坊的烟', () => {
  it('建造中不冒；建成会冒，停 / 放时浓淡淡出与复现', () => {
    expect(buildSmokehouseSiteGeometry().smoke).toBeUndefined()
    const finished = buildSmokehouseGeometry().parts.smoke
    expect(finished).toBeDefined()

    const smoke = mountSmoke(finished!, uniform(0))
    // 停：浓淡淡出到 0（不越界），整串收起来
    for (let index = 0; index < 30; index++) stepSmoke(smoke, 0.1, false)
    expect({
      strength: smoke.strength,
      visible: smoke.mesh.visible,
      level: smoke.level.value,
    }).toEqual({ strength: 0, visible: false, level: 0 })

    // 放：浓淡爬回 1（不越界），重新冒
    for (let index = 0; index < 30; index++) stepSmoke(smoke, 0.1, true)
    expect({
      strength: smoke.strength,
      visible: smoke.mesh.visible,
      level: smoke.level.value,
    }).toEqual({ strength: 1, visible: true, level: 1 })
  })
})
