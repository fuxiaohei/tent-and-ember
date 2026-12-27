/**
 * 建造：扣料开工、没料拒绝、一格一座、进度条推满成形；
 * 床位 / 放下点 / 采集锚点由建筑派生。
 */
import { describe, expect, it } from 'vitest'
import { VILLAGER_COUNT } from '@src/game/core/villagers'
import {
  canBuild,
  dropPointsOf,
  housingOf,
  specOf,
  startBuilding,
  stepBuildings,
  workAnchorsOf,
  type Building,
  type BuildingKind,
} from '@src/game/core/construction'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'
import { tilesOf } from '@test/core/worldFixtures'

const camp = { col: 0, row: 0 }
/** home (0,0)：树 2 格、水 3 格，其余是空草地 */
const tiles = tilesOf({
  '2,0': { inside: true, terrain: 'forest', element: 'dense-forest' },
  '3,0': { inside: true, terrain: 'lake' },
})
const rich: ResourceStock = { ...EMPTY_RESOURCES, wood: 100, stone: 50 }

describe('开工', () => {
  it('扣料开工：费用从库存扣掉；没料交回 null', () => {
    const started = startBuilding(tiles, [], camp, 'warehouse', { col: 2, row: 2 }, rich)!
    expect({
      stock: started.stock,
      building: started.buildings[0],
    }).toEqual({
      stock: { ...rich, wood: rich.wood - 50, stone: rich.stone - 10 },
      building: { kind: 'warehouse', coord: { col: 2, row: 2 }, progress: 0 },
    })
    // 差一口石头也拒
    expect(
      startBuilding(tiles, [], camp, 'warehouse', { col: 2, row: 2 }, {
        ...EMPTY_RESOURCES,
        wood: 50,
        stone: 9,
      }),
    ).toBeNull()
  })

  it('一格一座：水格 / 有主格 / 营地格不给盖，空地才盖', () => {
    const started = startBuilding(tiles, [], camp, 'home', { col: 2, row: 2 }, rich)!
    expect({
      again: startBuilding(tiles, started.buildings, camp, 'home', { col: 2, row: 2 }, rich),
      water: canBuild(tiles, started.buildings, camp, { col: 3, row: 0 }),
      forest: canBuild(tiles, started.buildings, camp, { col: 2, row: 0 }),
      onCamp: canBuild(tiles, started.buildings, camp, camp),
      open: canBuild(tiles, started.buildings, camp, { col: 4, row: 4 }),
    }).toEqual({ again: null, water: false, forest: false, onCamp: false, open: true })
  })
})

describe('施工进度', () => {
  it('推满工期成形：进 completed，已成形的不再动', () => {
    const stage = specOf('home').stageGameSeconds
    const started = startBuilding(tiles, [], camp, 'home', { col: 2, row: 2 }, rich)!
    const half = stepBuildings(started.buildings, 0, stage / 2)
    expect({
      progress: half.buildings[0]!.progress,
      completed: half.completed,
    }).toEqual({ progress: stage / 2, completed: [] })
    const done = stepBuildings(half.buildings, stage / 2, stage)
    expect({
      progress: done.buildings[0]!.progress,
      completed: done.completed.map((building) => building.kind),
    }).toEqual({ progress: stage, completed: ['home'] })
    const idle = stepBuildings(done.buildings, stage, stage + 1000)
    expect(idle.buildings[0]).toBe(done.buildings[0])
    expect(idle.completed).toEqual([])
  })
})

describe('建筑派生', () => {
  const done = (kind: BuildingKind, col: number): Building => ({
    kind,
    coord: { col, row: 1 },
    progress: specOf(kind).stageGameSeconds,
  })
  const buildings = [done('home', 5), done('warehouse', 6), done('wood-camp', 7), done('home', 8)]

  it('床位 = 营地开局人数 + 每居所几张床；放下点 = 营地 + 仓库；工位只扩自己那一种', () => {
    expect({
      housing: housingOf(buildings),
      drops: dropPointsOf(camp, buildings).map((coord) => coord.col),
      wood: workAnchorsOf(camp, buildings).wood.map((coord) => coord.col),
      stone: workAnchorsOf(camp, buildings).stone.map((coord) => coord.col),
      fish: workAnchorsOf(camp, buildings).fish.map((coord) => coord.col),
    }).toEqual({
      housing: VILLAGER_COUNT + 2 * specOf('home').beds,
      drops: [0, 6],
      wood: [0, 7],
      stone: [0],
      fish: [0],
    })
  })
})
