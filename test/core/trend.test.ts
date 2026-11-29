import { describe, expect, it } from 'vitest'
import type { BuildSite } from '@src/game/core/construction'
import type { PlantationFarm } from '@src/game/core/farm'
import type { CartTrip } from '@src/game/core/hex/delivery'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { SiteHarvest } from '@src/game/core/hex/harvest'
import type { ResourceStock } from '@src/game/core/resources'
import { totalHeldResources } from '@src/game/core/trend'

const at = (col: number, row: number): TileCoord => ({ col, row })
const site = (building: BuildSite['building'], coord: TileCoord): BuildSite => ({
  building,
  coord,
  startedAt: 0,
  workers: [],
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
const farm = (stored: number): PlantationFarm => ({
  coord: at(5, 5),
  order: [],
  fields: [],
  nextIndex: 0,
  plantSeq: 0,
  stored,
  pendingPlant: false,
  harvest: null,
  lastAt: 0,
})

describe('资源趋势持有量', () => {
  it('把仓储、场内库存和未卸货的车加起来；已卸货返程的车不重复算', () => {
    const storage: ResourceStock = { wood: 5, stone: 1, food: 2, fish: 3 }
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
      [
        cart('wood', 10, false),
        cart('stone', 2, true),
        cart('food', 3, false),
        cart('fish', 4, false),
      ],
    )

    expect(total).toEqual({ wood: 22, stone: 5, food: 13, fish: 13 })
  })

  it('没有生产设施时与仓储合计一致', () => {
    const storage: ResourceStock = { wood: 5, stone: 1, food: 2, fish: 3 }
    expect(totalHeldResources(storage, [], [], [], [])).toEqual(storage)
  })
})
