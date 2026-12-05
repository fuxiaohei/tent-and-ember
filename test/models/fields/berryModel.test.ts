import { describe, expect, it } from 'vitest'
import { CROP_STAGES, type CropStage } from '@src/game/core/hex/specimens'
import { buildBerryFieldGeometry } from '@src/game/models/fields/berryModel'

const geometryOf = (stage: CropStage) => {
  const parts = buildBerryFieldGeometry(stage)
  const positions = parts.body.getAttribute('position')
  const colors = parts.body.getAttribute('color')
  return { parts, positions, colors }
}

/** 红果（`fruit` / `fruitDark`）的顶点：假光照只是按比例压暗，r/g 的比值不会变 */
const fruitVertices = (stage: CropStage): number => {
  const { colors } = geometryOf(stage)
  let count = 0
  for (let index = 0; index < colors.count; index++) {
    const r = colors.getX(index)
    const g = colors.getY(index)
    const b = colors.getZ(index)
    if (r > 0.2 && r / g > 2 && r / b > 2.5) count++
  }
  return count
}

/** 本体最高点：植株长到多高 */
const topOf = (stage: CropStage): number => {
  const { positions } = geometryOf(stage)
  let top = -Infinity
  for (let index = 0; index < positions.count; index++) {
    top = Math.max(top, positions.getY(index))
  }
  return top
}

describe('莓果田四茬', () => {
  it('四茬都出本体与阴影，红果只在结果态出现', () => {
    const fruit = Object.fromEntries(CROP_STAGES.map((stage) => [stage, fruitVertices(stage)]))
    expect(fruit).toEqual({ sown: 0, growing: 0, ripe: expect.any(Number), harvested: 0 })
    expect(fruit.ripe).toBeGreaterThan(0)
    for (const stage of CROP_STAGES) {
      const { parts } = geometryOf(stage)
      expect(parts.body.getAttribute('position').count).toBeGreaterThan(0)
      expect(parts.shadow.getAttribute('position').count).toBeGreaterThan(0)
    }
  })

  it('植株从播种长到结果，收完比成长态还矮一截', () => {
    expect(topOf('sown')).toBeLessThan(topOf('growing'))
    expect(topOf('growing')).toBeLessThanOrEqual(topOf('ripe'))
    expect(topOf('harvested')).toBeLessThan(topOf('growing'))
  })
})
