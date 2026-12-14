import { describe, expect, it } from 'vitest'
import { CROP_GROW_GAME_SECONDS } from '@src/game/core/balance'
import type { BuildSite } from '@src/game/core/construction'
import type { FarmField, PlantationFarm } from '@src/game/core/farm'
import type { CartTrip } from '@src/game/core/hex/delivery'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { SiteHarvest } from '@src/game/core/hex/harvest'
import { EMPTY_RESOURCES, type ResourceStock } from '@src/game/core/resources'
import { totalHeldResources } from '@src/game/core/trend'

const at = (col: number, row: number): TileCoord => ({ col, row })
const site = (building: BuildSite['building'], coord: TileCoord): BuildSite => ({
  building,
  coord,
  startedAt: 0,
  workers: [],
  paused: false,
})
const harvest = (camp: TileCoord, stored: number): SiteHarvest => ({
  camp,
  target: null,
  targetAmount: 0,
  taken: 0,
  stored,
  lastAt: 0,
})
const cart = (kind: CartTrip['kind'], load: number, delivered: boolean): CartTrip => ({
  camp: at(0, 0),
  dest: at(1, 0),
  kind,
  load,
  departAt: 0,
  arriveAt: 1,
  backAt: 2,
  delivered,
})
const farm = (stored: number, fields: readonly FarmField[] = []): PlantationFarm => ({
  coord: at(5, 5),
  order: [],
  fields,
  nextIndex: 0,
  plantSeq: 0,
  crop: 'berry',
  stored,
  pendingPlant: false,
  harvest: null,
  lastAt: 0,
})

describe('资源趋势持有量', () => {
  it('把仓储、场内库存和未卸货的车加起来；已卸货返程的车不重复算', () => {
    const storage: ResourceStock = { ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 }
    const sites = [
      site('lumber-camp', at(0, 0)),
      site('quarry', at(1, 0)),
      site('fishery', at(2, 0)),
      site('plantation', at(3, 0)),
    ]
    const total = totalHeldResources(
      storage,
      sites,
      [harvest(at(0, 0), 7), harvest(at(1, 0), 4), harvest(at(2, 0), 6)],
      [farm(8)],
      [],
      [],
      [],
      [],
      [
        cart('wood', 10, false),
        cart('stone', 2, true),
        cart('food', 3, false),
        cart('fish', 4, false),
      ],
    )

    expect(total).toEqual({ ...EMPTY_RESOURCES, wood: 22, stone: 5, food: 13, fish: 13 })
  })

  it('成熟田里没采的产量算进持有量；采进库存、采完都不重复算', () => {
    const storage: ResourceStock = EMPTY_RESOURCES
    const field = (over: Partial<FarmField>): FarmField => ({
      coord: at(6, 6),
      home: at(5, 5),
      crop: 'berry',
      plantedAt: 0,
      yield: 60,
      grownSeconds: CROP_GROW_GAME_SECONDS,
      ripenedAt: null,
      harvestedAt: null,
      collected: 0,
      ...over,
    })
    // 还在长的不计入
    const growing = totalHeldResources(
      storage,
      [],
      [],
      [farm(0, [field({ grownSeconds: 100 })])],
      [],
      [],
      [],
      [],
      [],
    )
    expect(growing.food).toBe(0)
    // 熟了的剩余整份计入；采进种植园库存后改记库存，合计不动
    expect(totalHeldResources(storage, [], [], [farm(0, [field({})])], [], [], [], [], []).food).toBe(
      60,
    )
    expect(
      totalHeldResources(storage, [], [], [farm(25, [field({ collected: 25 })])], [], [], [], [], [])
        .food,
    ).toBe(60)
    // 采完的田不再算，产量都在库存里
    expect(
      totalHeldResources(
        storage,
        [],
        [],
        [farm(60, [field({ collected: 60, harvestedAt: 3600 })])],
        [],
        [],
        [],
        [],
        [],
      ).food,
    ).toBe(60)
  })

  it('锯木厂的原料算木头持有、产品算木板持有', () => {
    const storage: ResourceStock = { ...EMPTY_RESOURCES, wood: 10 }
    const mill = { coord: at(4, 0), raw: 10, stored: 3, progress: 0, lastAt: 0 }
    expect(totalHeldResources(storage, [], [], [], [mill], [], [], [], [])).toEqual({
      ...EMPTY_RESOURCES,
      wood: 20,
      plank: 3,
    })
  })

  it('熏鱼坊的两种原料与产品都算持有：木头 / 鱼 / 熏鱼分开记', () => {
    const storage: ResourceStock = { ...EMPTY_RESOURCES, wood: 10, fish: 5 }
    const shop = {
      coord: at(4, 0),
      rawWood: 7,
      rawFish: 2,
      stored: 4,
      progress: 0,
      lastAt: 0,
    }
    expect(totalHeldResources(storage, [], [], [], [], [shop], [], [], [])).toEqual({
      ...EMPTY_RESOURCES,
      wood: 17,
      fish: 7,
      'smoked-fish': 4,
    })
  })

  it('砖窑的两种原料与产品都算持有：木头 / 黏土 / 砖分开记', () => {
    const storage: ResourceStock = { ...EMPTY_RESOURCES, wood: 10, clay: 5 }
    const kiln = { coord: at(4, 0), rawWood: 7, rawClay: 2, stored: 4, progress: 0, lastAt: 0 }
    expect(totalHeldResources(storage, [], [], [], [], [], [kiln], [], [])).toEqual({
      ...EMPTY_RESOURCES,
      wood: 17,
      clay: 7,
      brick: 4,
    })
  })

  it('工坊的两种原料与产品都算持有：木头 / 金属 / 工具分开记', () => {
    const storage: ResourceStock = { ...EMPTY_RESOURCES, wood: 10, metal: 5 }
    const forge = { coord: at(4, 0), rawWood: 7, rawMetal: 2, stored: 4, progress: 0, lastAt: 0 }
    expect(totalHeldResources(storage, [], [], [], [], [], [], [forge], [])).toEqual({
      ...EMPTY_RESOURCES,
      wood: 17,
      metal: 7,
      tools: 4,
    })
  })

  it('没有生产设施时与仓储合计一致', () => {
    const storage: ResourceStock = { ...EMPTY_RESOURCES, wood: 5, stone: 1, food: 2, fish: 3 }
    expect(totalHeldResources(storage, [], [], [], [], [], [], [], [])).toEqual(storage)
  })
})
