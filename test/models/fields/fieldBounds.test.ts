import { describe, expect, it } from 'vitest'
import { HEX_SIZE } from '@src/game/core/hex/coords'
import { CROP_STAGES } from '@src/game/core/hex/specimens'
import { BED_TOP } from '@src/game/models/fields/bed'
import { FIELDS } from '@src/game/models/fields/registry'

describe('田地几何', () => {
  it('每类作物的每个茬口都收在一格内，坐标有限且苗床不被风带起', () => {
    const broken: string[] = []
    for (const [id, make] of Object.entries(FIELDS)) {
      for (const stage of CROP_STAGES) {
        const parts = make(stage)
        const positions = parts.body.getAttribute('position')
        const flex = parts.body.getAttribute('flagFlex')
        let reach = 0
        let bedFlex = 0
        let finite = true
        for (let i = 0; i < positions.count; i++) {
          const x = positions.getX(i)
          const y = positions.getY(i)
          const z = positions.getZ(i)
          finite &&= Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
          reach = Math.max(reach, Math.abs(x), Math.abs(x) / 2 + (Math.abs(z) * Math.sqrt(3)) / 2)
          if (y <= BED_TOP) bedFlex = Math.max(bedFlex, flex.getX(i))
        }
        const limit = HEX_SIZE * Math.sqrt(3) / 2
        if (!finite || reach > limit || bedFlex > 0 || parts.shadow.getAttribute('position').count === 0) {
          broken.push(`${id}:${stage}`)
        }
      }
    }
    expect(broken).toEqual([])
  })
})
