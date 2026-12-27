/**
 * 村民简模：配方确定、部件齐全、面数在预算内。
 */
import { describe, expect, it } from 'vitest'
import {
  VILLAGER_STYLES,
  buildVillagerGeometry,
  villagerRecipe,
} from '@src/game/models/villager/villagerModel'

/** 身 + 双臂的三角面预算（简模：不做关节树） */
const FIGURE_TRIANGLES = 700

function triangles(geometry: { getAttribute(name: string): unknown }): number {
  const position = geometry.getAttribute('position') as { count: number }
  return position.count / 3
}

describe('村民简模', () => {
  it('配方确定：同种子同人；行头在三档里、身高在微差带里', () => {
    const recipe = villagerRecipe(42)
    expect(villagerRecipe(42)).toEqual(recipe)
    expect(VILLAGER_STYLES).toContain(recipe.style)
    expect(recipe.height).toBeGreaterThanOrEqual(0.92)
    expect(recipe.height).toBeLessThanOrEqual(1.08)
  })

  it('部件齐全、面数在预算内、几何可重放', () => {
    const figure = buildVillagerGeometry('indigo')
    expect(triangles(figure.body)).toBeGreaterThan(20)
    expect(triangles(figure.armL)).toBeGreaterThan(5)
    expect(triangles(figure.armR)).toBeGreaterThan(triangles(figure.armL))
    expect(triangles(figure.shadow)).toBeGreaterThan(0)
    const total =
      triangles(figure.body) + triangles(figure.armL) + triangles(figure.armR)
    expect(total).toBeLessThanOrEqual(FIGURE_TRIANGLES)
    const again = buildVillagerGeometry('indigo')
    expect(triangles(again.body)).toBe(triangles(figure.body))
    expect(triangles(again.armR)).toBe(triangles(figure.armR))
  })
})
