import { describe, expect, it } from 'vitest'
import { CROP_STAGES, type CropStage } from '@src/game/core/hex/specimens'
import { buildBerryFieldGeometry } from '@src/game/models/fields/berryModel'
import { buildCornFieldGeometry } from '@src/game/models/fields/cornModel'
import { buildWheatFieldGeometry } from '@src/game/models/fields/wheatModel'

/** 本体最高点：植株长到多高 */
const topOf = (stage: CropStage): number => {
  const positions = buildWheatFieldGeometry(stage).body.getAttribute('position')
  let top = -Infinity
  for (let index = 0; index < positions.count; index++) {
    top = Math.max(top, positions.getY(index))
  }
  return top
}

const cornTopOf = (stage: CropStage): number => {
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

/** 麦穗的金（`wheatEar` / `wheatEarDark`）：假光照按比例压暗，通道比值不变 */
const goldVertices = (stage: CropStage): number => {
  const colors = buildWheatFieldGeometry(stage).body.getAttribute('color')
  let count = 0
  for (let index = 0; index < colors.count; index++) {
    const r = colors.getX(index)
    const g = colors.getY(index)
    const b = colors.getZ(index)
    if (r / b > 6 && g / b > 4) count++
  }
  return count
}

describe('小麦田四茬', () => {
  it('四茬都有本体与阴影、结果态夹在莓果与玉米之间且最高，麦穗只在结果态抽出来', () => {
    const parts = CROP_STAGES.map((stage) => buildWheatFieldGeometry(stage))
    expect({
      filled: parts.every(
        (part) =>
          part.body.getAttribute('position').count > 0 &&
          part.shadow.getAttribute('position').count > 0,
      ),
      height: {
        aboveBerry: topOf('ripe') > berryTopOf('ripe'),
        belowCorn: topOf('ripe') < cornTopOf('ripe'),
        order:
          topOf('growing') < topOf('ripe') &&
          topOf('harvested') < topOf('growing') &&
          topOf('harvested') < 0.3,
      },
      ears: {
        growing: goldVertices('growing'),
        harvested: goldVertices('harvested'),
        ripe: goldVertices('ripe') > 0,
      },
    }).toEqual({
      filled: true,
      height: { aboveBerry: true, belowCorn: true, order: true },
      ears: { growing: 0, harvested: 0, ripe: true },
    })
  })
})
