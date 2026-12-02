import { describe, expect, it } from 'vitest'
import { BufferGeometry, Mesh } from 'three/webgpu'
import { stepSmoke, type MountedSmoke } from '@src/game/render/buildingMount'
import { buildSmokehouseGeometry } from '@src/game/models/buildings/smokehouseModel'
import { buildSmokehouseSiteGeometry } from '@src/game/models/buildings/smokehouseSiteModel'

const smokeOf = (): MountedSmoke => ({
  puffs: [new Mesh(new BufferGeometry()), new Mesh(new BufferGeometry())],
  at: { x: 0, y: 0, z: 0 },
  strength: 1,
})

describe('烟的停 / 放', () => {
  it('停止后烟自己淡出到无，重新播放又冒出来', () => {
    const smoke = smokeOf()
    for (let index = 0; index < 30; index++) stepSmoke(smoke, index * 0.1, 0.1, false)
    expect({
      strength: smoke.strength,
      visible: smoke.puffs.map((puff) => puff.visible),
    }).toEqual({ strength: 0, visible: [false, false] })
    for (let index = 0; index < 30; index++) stepSmoke(smoke, index * 0.1, 0.1, true)
    expect({
      strength: smoke.strength,
      visible: smoke.puffs.map((puff) => puff.visible),
    }).toEqual({ strength: 1, visible: [true, true] })
  })
})

describe('熏鱼坊的烟', () => {
  it('烧鱼堆建成才冒烟，建造中不冒', () => {
    const finished = buildSmokehouseGeometry().parts.smoke
    const site = buildSmokehouseSiteGeometry().smoke
    expect({
      finished: (finished?.puffs.length ?? 0) >= 3,
      site,
    }).toEqual({ finished: true, site: undefined })
  })
})
