import { describe, expect, it } from 'vitest'
import { DAY_GAME_SECONDS } from '@src/game/core/balance'
import { totalGameSecondsOf } from '@src/game/core/construction'
import { hexDistance, sameCoord, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { roadTilesOf } from '@src/game/core/hex/roads'
import { GRID_FRAME } from '@src/game/core/hex/grid'
import { SCALE_MIN, TREE_SCALE_MAX, YOUNG_TREE_SCALE } from '@src/game/core/hex/trees'
import { EMPTY_RESOURCES } from '@src/game/core/resources'
import { selectionOf } from '@src/game/driver'
import { createGameWorld, type GameWorld } from '@src/game/world/gameWorld'
import { advanceTo, freeSpot, placeCamp } from './harness'

const DAY = DAY_GAME_SECONDS

/** 开一局：营地 + 伐木场，买下 Tree planting 再升成建成的 timber camp */
function timberTown(): { readonly world: GameWorld; readonly camp: TileCoord } {
  const world = createGameWorld({
    frame: GRID_FRAME,
    resources: { ...EMPTY_RESOURCES, wood: 3000, stone: 1000, food: 1000, fish: 1000, coin: 100 },
  })
  placeCamp(world)
  const lumber = freeSpot(world.view(), 'lumber-camp')!
  world.input.place = { building: 'lumber-camp', coord: lumber }
  world.tick()
  const site = world.view().sites.find((entry) => entry.building === 'lumber-camp')!
  advanceTo(world, site.startedAt! + totalGameSecondsOf('lumber-camp'))
  world.input.buyTech = 'tree-planting'
  world.tick()
  world.input.upgradeLumberCamp = lumber
  world.tick()
  const upgraded = world.view().sites.find((entry) => sameCoord(entry.coord, lumber))!
  advanceTo(world, upgraded.startedAt! + totalGameSecondsOf('timber-camp'))
  return { world, camp: lumber }
}

describe('植树（世界）', () => {
  it('建成的 timber camp 马上种第一格：树是缩小版、木头 0、没有 forest 元素', () => {
    const { world, camp } = timberTown()
    const view = world.view()
    const planting = view.plantings[0]!
    const trees = view.props.trees.filter((tree) => sameCoord(tree, planting.coord))
    const onRoad = roadTilesOf(view.roads).some((coord) => tileKey(coord) === tileKey(planting.coord))
    expect({
      groves: view.plantings.length,
      onRoad,
      near: hexDistance(camp, planting.coord) <= 4,
      onBuilding: view.sites.some((site) => sameCoord(site.coord, planting.coord)),
      element: view.tiles.get(planting.coord)?.element,
      trees: trees.length >= 2,
      woodless: trees.every((tree) => tree.wood === 0),
      young: trees.every((tree) => tree.scale < TREE_SCALE_MAX * YOUNG_TREE_SCALE + 1e-6),
      growth: selectionOf(view, planting.coord)?.growth,
    }).toEqual({
      groves: 1,
      onRoad: false,
      near: true,
      onBuilding: false,
      element: undefined,
      trees: true,
      woodless: true,
      young: true,
      growth: { progress: 0 },
    })
  })

  it('5 个生长期日后开第二格：第一格还不到 8 天，仍在长', () => {
    const { world } = timberTown()
    const first = world.view().plantings[0]!.coord
    advanceTo(world, world.view().seconds + 5 * DAY)
    const view = world.view()
    const progress = view.plantings.find((planting) => sameCoord(planting.coord, first))?.progress
    expect({
      groves: view.plantings.length,
      stillGrowing: progress !== undefined,
      between: progress !== undefined && progress > 0 && progress < 1,
    }).toEqual({ groves: 2, stillGrowing: true, between: true })
  })

  it('8 天生长期前不熟，再等 4 天半一定熟：元素变 forest、木头回到真实值', () => {
    const { world } = timberTown()
    const first = world.view().plantings[0]!.coord
    advanceTo(world, world.view().seconds + 7.5 * DAY)
    const early = world.view().tiles.get(first)?.element
    advanceTo(world, world.view().seconds + 5 * DAY)
    const done = world.view()
    const trees = done.props.trees.filter((tree) => sameCoord(tree, first))
    const element = done.tiles.get(first)?.element
    expect({
      early,
      forest: element === 'dense-forest' || element === 'sparse-forest',
      adult: trees.length >= 2 && trees.every((tree) => tree.scale >= SCALE_MIN - 1e-6),
      wood: trees.every((tree) => tree.wood > 0),
    }).toEqual({ early: undefined, forest: true, adult: true, wood: true })
  })

  it('冬天进度不动、不开新格；开春接着长', () => {
    const { world } = timberTown()
    // 按 5 天一格走，别让一次大跳把中间几格吞掉
    advanceTo(world, world.view().seconds + 5 * DAY)
    advanceTo(world, world.view().seconds + 5 * DAY)
    advanceTo(world, 15 * DAY)
    const winter = world.view()
    const grove = winter.plantings[0]!
    advanceTo(world, 17 * DAY)
    const still = world.view()
    advanceTo(world, 21 * DAY)
    const spring = world.view()
    const after = spring.plantings.find((planting) => sameCoord(planting.coord, grove.coord))
    expect({
      winterGroves: winter.plantings.length,
      sameProgress: still.plantings.find((p) => sameCoord(p.coord, grove.coord))?.progress,
      sameCount: still.plantings.length,
      resumed: after !== undefined && after.progress > grove.progress,
    }).toEqual({
      winterGroves: 1,
      sameProgress: grove.progress,
      sameCount: 1,
      resumed: true,
    })
  })

  it('暂停的 timber camp：进度停住，也不开新格', () => {
    const { world, camp } = timberTown()
    const before = world.view().plantings[0]!
    world.input.sitePause = { coord: camp, paused: true }
    world.tick()
    advanceTo(world, world.view().seconds + 3 * DAY)
    const paused = world.view()
    expect({
      groves: paused.plantings.length,
      progress: paused.plantings[0]?.progress,
    }).toEqual({ groves: 1, progress: before.progress })
  })

  it('存档往返：幼林格与进度原样读回来', () => {
    const { world } = timberTown()
    advanceTo(world, world.view().seconds + 3 * DAY)
    const before = world.view()
    const loaded = createGameWorld({ frame: GRID_FRAME, save: world.save() }).view()
    expect(loaded.plantings).toEqual(before.plantings)
  })
})
