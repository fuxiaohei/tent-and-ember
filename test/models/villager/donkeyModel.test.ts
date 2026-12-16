import { describe, expect, it } from 'vitest'
import { buildCaravan, buildCaravanCamp } from '@src/game/models/villager/caravanModel'
import { buildDonkeyGeometry, donkeyRecipe } from '@src/game/models/villager/donkeyModel'
import { DONKEY_LOADS } from '@src/game/models/villager/donkeyLoad'

describe('驮驴造型', () => {
  it('三种驮货搭配，无论是否带旗都在每驴 700–900 三角面以内', () => {
    const counts = DONKEY_LOADS.flatMap((load) => (['leader', 'pack'] as const).map((gear) => {
      const figure = buildDonkeyGeometry({ ...donkeyRecipe(1), load }, gear)
      return figure.parts.reduce((sum, part) => sum + part.geometry.getAttribute('position').count / 3, 0)
    }))
    expect(counts.every((count) => count >= 700 && count <= 900)).toBe(true)
  })

  it('扎营时卸下驮货，领队旗改立在帐旁，两头驴的毛色与行路时一致', () => {
    const road = buildCaravan('walk')
    const camp = buildCaravanCamp()
    const backHeight = (donkey: typeof road.donkeys[number]) => {
      const body = buildDonkeyGeometry(donkey.recipe, donkey.gear).parts.find((part) => part.bone === 'body')!
      body.geometry.computeBoundingBox()
      return body.geometry.boundingBox!.max.y
    }
    expect({
      coats: camp.donkeys.map((d) => d.recipe.coat),
      unloaded: camp.donkeys.every((d, i) => backHeight(d) < backHeight(road.donkeys[i]!) / 2),
      flags: camp.site.flags.length,
    }).toEqual({ coats: road.donkeys.map((d) => d.recipe.coat), unloaded: true, flags: 1 })
  })
})
