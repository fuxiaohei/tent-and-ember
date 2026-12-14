import { describe, expect, it } from 'vitest'
import { buildingSerialOf, totalGameSecondsOf } from '@src/game/core/construction'
import { hexDistance, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, placeCamp, placeResidence } from './harness'

/** 开一局：营地 + 两座建成的住宅，`home` 是第二座（编号 #2，看升级改不改号） */
function residenceTown(): { readonly world: GameWorld; readonly home: TileCoord } {
  const world = createGameWorld({
    resources: { ...EMPTY_RESOURCES, wood: 1000, stone: 1000, food: 1000, fish: 1000, coin: 500 },
  })
  placeCamp(world)
  placeResidence(world)
  const home = placeResidence(world)
  return { world, home }
}

describe('住宅升级石造住宅（世界）', () => {
  it('科技没买时没有升级按钮，提交升级也不动', () => {
    const { world, home } = residenceTown()
    const at = () => world.view().sites.find((site) => sameCoord(site.coord, home))!
    expect(at().residenceUpgrade).toBeUndefined()
    world.input.upgradeResidence = home
    world.tick()
    expect(at().building).toBe('residence')
  })

  it('买下科技后升级：扣 50 木 50 石、换两格工地，编号不随升级变，建完按钮收走', () => {
    const { world, home } = residenceTown()
    world.input.buyTech = 'stone-residence'
    world.tick()
    const before = world.view().sites.find((site) => sameCoord(site.coord, home))!
    expect(before.residenceUpgrade).toBeNull()
    const serial = buildingSerialOf(world.view().sites, home)
    const stock = world.view().storage

    world.input.upgradeResidence = home
    world.tick()
    const upgraded = world.view().sites.find((site) => sameCoord(site.coord, home))!
    const annex = upgraded.annexes![0]!
    expect({
      building: upgraded.building,
      stage: upgraded.stage,
      next: hexDistance(annex, home),
      element: world.view().tiles.get(annex)?.element,
      wood: stock.wood - world.view().storage.wood,
      stone: stock.stone - world.view().storage.stone,
      serial: buildingSerialOf(world.view().sites, home),
    }).toEqual({
      building: 'stone-residence',
      stage: 'foundation',
      next: 1,
      element: undefined,
      wood: 50,
      stone: 50,
      serial,
    })

    // 再点一次不换附属格；建完按钮收走
    world.input.upgradeResidence = home
    world.tick()
    const again = world.view().sites.find((site) => sameCoord(site.coord, home))!
    expect(again.annexes?.[0]).toEqual(annex)
    advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('stone-residence'))
    const done = world.view().sites.find((site) => sameCoord(site.coord, home))!
    expect({
      stage: done.stage,
      annexes: done.annexes?.length,
      button: done.residenceUpgrade,
    }).toEqual({ stage: 'finished', annexes: 1, button: undefined })
  })
})
