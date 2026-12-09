import { describe, expect, it } from 'vitest'
import { buildBlock, totalGameSecondsOf } from '@src/game/core/construction'
import { hexDistance, neighbors, sameCoord, type TileCoord } from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'

/** 开一局：营地 + 一座建成的伐木场，可选在伐木场边上落一座锯木场 */
function lumberTown(sawmill: boolean, wood = 2000): {
  readonly world: GameWorld
  readonly lumber: TileCoord
} {
  const world = createGameWorld({
    frame: GRID_FRAME,
    resources: { ...EMPTY_RESOURCES, wood, stone: 1000, food: 1000, fish: 1000, coin: 100 },
  })
  placeCamp(world)
  const lumber = freeSpot(world.view(), 'lumber-camp')!
  world.input.place = { building: 'lumber-camp', coord: lumber }
  world.tick()
  const site = world.view().sites.find((entry) => entry.building === 'lumber-camp')!
  advanceTo(world, site.startedAt! + totalGameSecondsOf('lumber-camp'))
  if (sawmill) {
    const spot = neighbors(lumber.col, lumber.row).find(
      (coord) => buildBlock('sawmill', coord, world.view().tiles, world.view().sites) === null,
    )!
    world.input.place = { building: 'sawmill', coord: spot }
    world.tick()
  }
  return { world, lumber }
}

describe('伐木场升级 timber camp（世界）', () => {
  it('买 Tree planting：扣 100 木头 + 30 金币，买过再提交不二次扣款', () => {
    const { world } = lumberTown(false)
    const before = world.view().storage
    world.input.buyTech = 'tree-planting'
    world.tick()
    const bought = world.view()
    world.input.buyTech = 'tree-planting'
    world.tick()
    expect({
      wood: before.wood - bought.storage.wood,
      coin: before.coin - bought.storage.coin,
      owned: bought.trade.tech.owned,
      again: world.view().storage.wood,
    }).toEqual({
      wood: 100,
      coin: 30,
      owned: ['tree-planting'],
      again: bought.storage.wood,
    })
  })

  it('木头不够时买不下 Tree planting', () => {
    const { world } = lumberTown(false, 50)
    advanceTo(world, world.view().seconds + 60)
    const coin = world.view().storage.coin
    world.input.buyTech = 'tree-planting'
    world.tick()
    expect({ owned: world.view().trade.tech.owned, coin: world.view().storage.coin }).toEqual({
      owned: [],
      coin,
    })
  })

  it('科技没买时没有升级按钮，提交升级也不动', () => {
    const { world, lumber } = lumberTown(false)
    expect(world.view().sites.find((site) => sameCoord(site.coord, lumber))?.lumberUpgrade).toBe(
      undefined,
    )
    world.input.upgradeLumberCamp = lumber
    world.tick()
    expect(world.view().sites.find((site) => sameCoord(site.coord, lumber))?.building).toBe(
      'lumber-camp',
    )
  })

  it('贴着锯木场的伐木场能升级：附属格避开锯木场那格，建成后照旧砍树', () => {
    const { world, lumber } = lumberTown(true)
    const sawmill = world.view().sites.find((site) => site.building === 'sawmill')!
    world.input.buyTech = 'tree-planting'
    world.tick()
    const before = world.view().sites.find((site) => sameCoord(site.coord, lumber))!
    expect(before.lumberUpgrade).toBeNull()
    expect(before.workers).toHaveLength(2)

    world.input.upgradeLumberCamp = lumber
    world.tick()
    const upgraded = world.view().sites.find((site) => sameCoord(site.coord, lumber))!
    const annex = upgraded.annexes![0]!
    expect({
      building: upgraded.building,
      stage: upgraded.stage,
      next: hexDistance(annex, lumber),
      onSawmill: sameCoord(annex, sawmill.coord),
      element: world.view().tiles.get(annex)?.element,
      workers: upgraded.workers.length,
    }).toEqual({
      building: 'timber-camp',
      stage: 'foundation',
      next: 1,
      onSawmill: false,
      element: undefined,
      workers: 2,
    })

    // 再点一次不会换附属格
    world.input.upgradeLumberCamp = lumber
    world.tick()
    expect(
      world.view().sites.find((site) => sameCoord(site.coord, lumber))?.annexes?.[0],
    ).toEqual(annex)

    advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('timber-camp'))
    const done = world.view().sites.find((site) => sameCoord(site.coord, lumber))!
    expect({
      building: done.building,
      stage: done.stage,
      harvest: done.harvest?.resource,
      workers: done.workers.length,
    }).toEqual({ building: 'timber-camp', stage: 'finished', harvest: 'wood', workers: 2 })
  })

  it('升级施工期间不采木头：建完那一拍不把工期补成产量', () => {
    const { world, lumber } = lumberTown(false)
    const harvestOf = () =>
      world.view().sites.find((site) => sameCoord(site.coord, lumber))!.harvest!
    world.input.buyTech = 'tree-planting'
    world.tick()
    // 先采一个游戏小时（1 木 / 小时），场里攒下一点木头
    advanceTo(world, world.view().seconds + 3600)
    const before = harvestOf().stored
    world.input.upgradeLumberCamp = lumber
    world.tick()
    const upgraded = world.view().sites.find((site) => sameCoord(site.coord, lumber))!
    advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('timber-camp'))
    expect(harvestOf().stored).toBeCloseTo(before)
  })

  it('存档往返：timber camp、附属格与施工进度都读得回来', () => {
    const { world, lumber } = lumberTown(false)
    world.input.buyTech = 'tree-planting'
    world.tick()
    world.input.upgradeLumberCamp = lumber
    world.tick()
    const upgraded = world.view().sites.find((site) => sameCoord(site.coord, lumber))!
    advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('timber-camp') / 2)
    const saved = world.save()
    const loaded = createGameWorld({ frame: GRID_FRAME, save: saved }).view()
    const restored = loaded.sites.find((site) => sameCoord(site.coord, lumber))!
    expect({
      building: restored.building,
      annex: restored.annexes?.[0],
      stage: restored.stage,
      owned: loaded.trade.tech.owned,
    }).toEqual({
      building: 'timber-camp',
      annex: upgraded.annexes?.[0],
      stage: 'construction',
      owned: ['tree-planting'],
    })
  })
})
