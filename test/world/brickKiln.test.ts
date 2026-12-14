import { describe, expect, it } from 'vitest'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameWorld } from '@src/game/world/gameWorld'
import { freeSpot, placeCamp } from './harness'

describe('砖窑解锁（世界）', () => {
  it('没买 Bricks 落不了砖窑；买下后能落，扣 100 木 50 黏土 50 石，3 个工位', () => {
    const world = createGameWorld({
      resources: {
        ...EMPTY_RESOURCES,
        wood: 500,
        stone: 500,
        clay: 500,
        food: 1000,
        fish: 1000,
        coin: 200,
      },
    })
    placeCamp(world)
    const spot = freeSpot(world.view(), 'brick-kiln')!
    world.input.place = { building: 'brick-kiln', coord: spot }
    world.tick()
    expect(world.view().sites.some((site) => site.building === 'brick-kiln')).toBe(false)

    world.input.buyTech = 'bricks'
    world.tick()
    const stock = world.view().storage
    world.input.place = { building: 'brick-kiln', coord: spot }
    world.tick()
    const site = world.view().sites.find((entry) => entry.building === 'brick-kiln')!
    expect({
      wood: stock.wood - world.view().storage.wood,
      clay: stock.clay - world.view().storage.clay,
      stone: stock.stone - world.view().storage.stone,
      workers: site.workers.length,
    }).toEqual({ wood: 100, clay: 50, stone: 50, workers: 3 })
  })
})
