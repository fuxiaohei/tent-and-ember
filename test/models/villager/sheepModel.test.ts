import { describe, expect, it } from 'vitest'
import { buildSkinGeometry } from '@src/game/models/kit/skin'
import {
  SHEEP_WOOL_TONES,
  buildSheepGeometry,
  sheepRecipe,
  type SheepFigure,
} from '@src/game/models/villager/sheepModel'

const trianglesOf = (figure: SheepFigure): number =>
  figure.parts.reduce((sum, part) => sum + part.geometry.getAttribute('position').count / 3, 0)

/** 一整只羊（含所有部件）的三角面数与脚底高度 */
function measure(figure: SheepFigure): { tris: number; foot: number } {
  const skin = buildSkinGeometry(figure.bones, figure.parts)
  skin.computeBoundingBox()
  return { tris: trianglesOf(figure), foot: skin.boundingBox!.min.y }
}

/** 两只羊的部件几何一字不差 */
const sameFigure = (a: SheepFigure, b: SheepFigure): boolean => {
  const vertices = (figure: SheepFigure): string =>
    JSON.stringify(
      figure.parts.map((part) => Array.from(part.geometry.getAttribute('position').array)),
    )
  return vertices(a) === vertices(b)
}

describe('绵羊造型', () => {
  it('旺毛 700–900 三角面，脚踩在地上', () => {
    const rows = SHEEP_WOOL_TONES.map((wool) => measure(buildSheepGeometry(wool)))
    expect({
      budget: rows.every(({ tris }) => tris >= 700 && tris <= 900),
      grounded: rows.every(({ foot }) => Math.abs(foot) < 0.01),
    }).toEqual({ budget: true, grounded: true })
  })

  it('同种子同羊可回放：同种子几何一字不差；负数种子按无符号 32 位归一（-1 就是 2^32-1）', () => {
    const figure = (seed: number) => buildSheepGeometry(sheepRecipe(seed))
    expect({
      replay: [0, 42, 0xffffffff].every((seed) => sameFigure(figure(seed), figure(seed))),
      normalized: sameFigure(figure(-1), figure(0xffffffff)),
    }).toEqual({ replay: true, normalized: true })
  })
})
