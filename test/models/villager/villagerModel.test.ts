/**
 * 村民整模：配方确定、部件齐全、面数在预算内；工具按动作给。
 */
import { describe, expect, it } from 'vitest'
import {
  VILLAGER_BUILDS,
  VILLAGER_COATS,
  VILLAGER_FEET,
  VILLAGER_HAIRS,
  VILLAGER_HATS,
  VILLAGER_PACKS,
} from '@src/game/models/villager/villagerStyle'
import { villagerRecipe } from '@src/game/models/villager/villagerRecipe'
import { buildVillagerGeometry } from '@src/game/models/villager/villagerModel'
import { buildVillagerTool } from '@src/game/models/villager/villagerTool'

/** 整人三角面预算（主项目口径 500–600，留点帽型余量） */
const FIGURE_TRIANGLES = 900

function triangles(geometry: { getAttribute(name: string): unknown }): number {
  const position = geometry.getAttribute('position') as { count: number }
  return position.count / 3
}

describe('村民整模', () => {
  it('配方确定：同种子同一套行头，取值都在词表里', () => {
    const recipe = villagerRecipe(42)
    expect(villagerRecipe(42)).toEqual(recipe)
    expect({
      build: VILLAGER_BUILDS.includes(recipe.build),
      hair: VILLAGER_HAIRS.includes(recipe.hair),
      hat: VILLAGER_HATS.includes(recipe.hat),
      coat: VILLAGER_COATS.includes(recipe.coat),
      foot: VILLAGER_FEET.includes(recipe.foot),
      pack: VILLAGER_PACKS.includes(recipe.pack),
    }).toEqual({ build: true, hair: true, hat: true, coat: true, foot: true, pack: true })
  })

  it('部件齐全、面数在预算内、几何可重放', () => {
    const figure = buildVillagerGeometry(villagerRecipe(7))
    expect(new Set(figure.parts.map((part) => part.bone))).toEqual(
      new Set(figure.bones.map((bone) => bone.name)),
    )
    expect(triangles(figure.shadow)).toBeGreaterThan(0)
    const total = figure.parts.reduce((sum, part) => sum + triangles(part.geometry), 0)
    expect(total).toBeGreaterThanOrEqual(300)
    expect(total).toBeLessThanOrEqual(FIGURE_TRIANGLES)
    const again = buildVillagerGeometry(villagerRecipe(7))
    const againTotal = again.parts.reduce((sum, part) => sum + triangles(part.geometry), 0)
    expect(againTotal).toBe(total)
  })

  it('工具对活：斧 / 镐 / 竿各归各的动作，闲站与走路空手', () => {
    expect({
      chop: buildVillagerTool('chop') !== null,
      quarry: buildVillagerTool('quarry') !== null,
      fish: buildVillagerTool('fish') !== null,
      idle: buildVillagerTool('idle'),
      walk: buildVillagerTool('walk'),
    }).toEqual({ chop: true, quarry: true, fish: true, idle: null, walk: null })
  })
})
