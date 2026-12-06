import { describe, expect, it } from 'vitest'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { Villager } from '@src/game/core/villagers'
import type { BuildingId } from '@src/game/core/hex/specimens'
import { selectedVillagerOf } from '@src/game/world/gameWorld'

const at = (col: number, row: number): TileCoord => ({ col, row })

const villager: Villager = {
  id: 2,
  name: 'Cora',
  seed: 12345,
  home: at(3, 4),
  workplace: at(7, 8),
}
const sites: readonly { coord: TileCoord; building: BuildingId }[] = [
  { coord: at(3, 4), building: 'base-camp' },
  { coord: at(7, 8), building: 'lumber-camp' },
]

describe('名片读数', () => {
  it('住处与工作地都映射出建筑', () => {
    expect(selectedVillagerOf([villager], sites, 2)).toEqual({
      id: 2,
      name: 'Cora',
      seed: 12345,
      home: { coord: at(3, 4), building: 'base-camp' },
      workplace: { coord: at(7, 8), building: 'lumber-camp' },
    })
  })

  it('闲人工作地是 null；没选中 / 人不在了交回 null', () => {
    expect(selectedVillagerOf([{ ...villager, workplace: null }], sites, 2)?.workplace).toBeNull()
    expect(selectedVillagerOf([villager], sites, null)).toBeNull()
    expect(selectedVillagerOf([villager], sites, 9)).toBeNull()
  })

  it('工作地找不到建筑交回 null', () => {
    expect(selectedVillagerOf([villager], [sites[0]!], 2)).toBeNull()
  })
})
