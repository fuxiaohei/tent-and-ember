import { describe, expect, it } from 'vitest'
import { CROP_STAGES, type CropStage } from '@src/game/core/hex/specimens'
import { buildBerryFieldGeometry } from '@src/game/models/fields/berryModel'
import { buildCabbageFieldGeometry } from '@src/game/models/fields/cabbageModel'

/** 本体最高点：植株长到多高 */
const topOf = (stage: CropStage): number => {
  const positions = buildCabbageFieldGeometry(stage).body.getAttribute('position')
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

/** 菜心的浅绿（`cabbageHead` / `cabbageHeadDark`）：假光照按比例压暗，通道比值不变；
 * 叶、土、枯叶都是深绿或褐黄，r/g 进不了浅绿的区间 */
const headVertices = (stage: CropStage): number => {
  const colors = buildCabbageFieldGeometry(stage).body.getAttribute('color')
  let count = 0
  for (let index = 0; index < colors.count; index++) {
    const r = colors.getX(index)
    const g = colors.getY(index)
    const b = colors.getZ(index)
    if (r / g > 0.6 && r / g < 1.05 && b / g < 0.55 && g > 0.4) count++
  }
  return count
}

describe('卷心菜田四茬', () => {
  it('四茬都出本体与阴影，整株贴地、比莓果丛还矮', () => {
    for (const stage of CROP_STAGES) {
      const parts = buildCabbageFieldGeometry(stage)
      expect(parts.body.getAttribute('position').count).toBeGreaterThan(0)
      expect(parts.shadow.getAttribute('position').count).toBeGreaterThan(0)
    }
    expect(topOf('ripe')).toBeLessThan(berryTopOf('ripe'))
  })

  it('结果态最高，成长态矮一截，收获完只剩贴地的茬', () => {
    expect(topOf('growing')).toBeLessThan(topOf('ripe'))
    expect(topOf('harvested')).toBeLessThan(topOf('growing'))
    expect(topOf('harvested')).toBeLessThan(0.3)
  })

  it('菜心只在结果态包出来', () => {
    expect(headVertices('growing')).toBe(0)
    expect(headVertices('harvested')).toBe(0)
    expect(headVertices('ripe')).toBeGreaterThan(0)
  })
})
