import { describe, expect, it } from 'vitest'
import { buildSkinGeometry } from '@src/game/models/kit/skin'
import {
  SHEEP_WOOL_TONES,
  buildSheepGeometry,
  type SheepFigure,
} from '@src/game/models/villager/sheepModel'

const trianglesOf = (figure: SheepFigure): number =>
  figure.parts.reduce((sum, part) => sum + part.geometry.getAttribute('position').count / 3, 0)

/** 一整只羊（含所有部件）的落地高度、宽度与脚底高度 */
function measure(figure: SheepFigure): { tris: number; height: number; width: number; foot: number } {
  const skin = buildSkinGeometry(figure.bones, figure.parts)
  skin.computeBoundingBox()
  const box = skin.boundingBox!
  return {
    tris: trianglesOf(figure),
    height: box.max.y - box.min.y,
    width: box.max.x - box.min.x,
    foot: box.min.y,
  }
}

describe('绵羊造型', () => {
  it('两种毛量：旺毛 700–900、剪毛后 350–550 三角面；剪毛后更矮更窄，脚都踩在地上', () => {
    const rows = SHEEP_WOOL_TONES.map((wool) => {
      const full = measure(buildSheepGeometry({ seed: 1, wool }, false))
      const shorn = measure(buildSheepGeometry({ seed: 1, wool }, true))
      return { full, shorn }
    })
    expect({
      fullBudget: rows.every(({ full }) => full.tris >= 700 && full.tris <= 900),
      shornBudget: rows.every(({ shorn }) => shorn.tris >= 350 && shorn.tris <= 550),
      slimmer: rows.every(({ full, shorn }) => full.height > shorn.height && full.width > shorn.width),
      grounded: rows.every(
        ({ full, shorn }) => Math.abs(full.foot) < 0.01 && Math.abs(shorn.foot) < 0.01,
      ),
    }).toEqual({ fullBudget: true, shornBudget: true, slimmer: true, grounded: true })
  })
})
