import { describe, expect, it } from 'vitest'
import { CROP_STAGES, type CropStage } from '@src/game/core/hex/specimens'
import { buildBerryFieldGeometry } from '@src/game/models/fields/berryModel'
import { buildCornFieldGeometry } from '@src/game/models/fields/cornModel'

/** 本体最高点：植株长到多高 */
const topOf = (stage: CropStage): number => {
  const positions = buildCornFieldGeometry(stage).body.getAttribute('position')
  let top = -Infinity
  for (let index = 0; index < positions.count; index++) {
    top = Math.max(top, positions.getY(index))
  }
  return top
}

const berryTopOf = (stage: CropStage): number => {
  const positions = buildBerryFieldGeometry(stage).body.getAttribute('position')
  let top = -Infinity
  for (let index = 0; index < positions.count; index++) {
    top = Math.max(top, positions.getY(index))
  }
  return top
}

/** 玉米棒 / 雄穗的黄（`cornCob` / `cornCobDark`）：假光照按比例压暗，通道比值不变 */
const yellowVertices = (stage: CropStage): number => {
  const colors = buildCornFieldGeometry(stage).body.getAttribute('color')
  let count = 0
  for (let index = 0; index < colors.count; index++) {
    const r = colors.getX(index)
    const g = colors.getY(index)
    const b = colors.getZ(index)
    if (r / b > 8 && g / b > 4) count++
  }
  return count
}

describe('玉米田四茬', () => {
  it('四茬都出本体与阴影，玉米比莓果高一倍以上', () => {
    for (const stage of CROP_STAGES) {
      const parts = buildCornFieldGeometry(stage)
      expect(parts.body.getAttribute('position').count).toBeGreaterThan(0)
      expect(parts.shadow.getAttribute('position').count).toBeGreaterThan(0)
    }
    expect(topOf('ripe')).toBeGreaterThan(berryTopOf('ripe') * 2)
  })

  it('结果态最高，成长态矮一截，收获完只剩茬子', () => {
    expect(topOf('growing')).toBeLessThan(topOf('ripe'))
    expect(topOf('harvested')).toBeLessThan(topOf('growing'))
    expect(topOf('harvested')).toBeLessThan(0.3)
  })

  it('玉米棒只在结果态挂出来', () => {
    expect(yellowVertices('growing')).toBe(0)
    expect(yellowVertices('harvested')).toBe(0)
    expect(yellowVertices('ripe')).toBeGreaterThan(0)
  })
})
