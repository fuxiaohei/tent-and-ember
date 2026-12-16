import { describe, expect, it } from 'vitest'
import { caravanPostOf } from '@src/game/core/hex/caravanPost'
import type { TileCoord } from '@src/game/core/hex/coords'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

const FLAT: TileInfo = { inside: true, terrain: 'flat' }
const LAKE: TileInfo = { inside: true, terrain: 'lake' }
const FOREST: TileInfo = { inside: true, terrain: 'forest', element: 'dense-forest' }

/**
 * 一行格子的小岛：只登记的格子在地块内（行外都算图外，所以整行都是地图边缘）。
 * `order` 就是挑格时的先后（同距时取它）。
 */
function rowMap(
  entries: readonly (readonly [TileCoord, TileInfo])[],
): { tiles: TileMap; cells: readonly TileCoord[] } {
  const cells = new Map(entries.map(([coord, info]) => [`${coord.col},${coord.row}`, info]))
  const tiles: TileMap = {
    get: (coord) => cells.get(`${coord.col},${coord.row}`),
    withoutElement: () => tiles,
    withElement: () => tiles,
  }
  return { tiles, cells: entries.map(([coord]) => coord) }
}

/** cols 0..count-1 的一整行平地；单行格子的中心距只看列差 */
function plainRow(count: number): { tiles: TileMap; cells: readonly TileCoord[] } {
  return rowMap(Array.from({ length: count }, (_, col) => [{ col, row: 0 }, FLAT] as const))
}

describe('商队出现点挑格', () => {
  it('商队出现点候选：取离市场最近贴边格，跳过水面 / 工地 / 田，空地优先于树格，都带元素再比远近', () => {
    {
      const { tiles, cells } = plainRow(6)
      const market: TileCoord = { col: 1, row: 0 }
      // 市场在 (1,0)：(0,0) 与 (2,0) 贴着工地出局，最近的候选是两列外的 (3,0)
      expect(caravanPostOf(cells, tiles, [{ coord: market }], market)).toEqual({ col: 3, row: 0 })
      // (3,0) 是田：田格也出局，最近候选退到 (4,0)
      expect(caravanPostOf(cells, tiles, [{ coord: market }], market, [{ col: 3, row: 0 }])).toEqual({
        col: 4,
        row: 0,
      })
    }
    {
      const market: TileCoord = { col: 1, row: 0 }
      const sites = [{ coord: market }]
      const make = (marks: Readonly<Record<number, TileInfo>>) =>
        rowMap(
          Array.from(
            { length: 6 },
            (_, col) => [{ col, row: 0 }, marks[col] ?? FLAT] as const,
          ),
        )
      // (3,0) 是水：最近候选退到 (4,0)
      const water = make({ 3: LAKE })
      expect(caravanPostOf(water.cells, water.tiles, sites, market)).toEqual({ col: 4, row: 0 })
      // (2,1) 是树，还是离市场最近的候选：宁远也要空地，取走得到的空地 (3,0)
      const treed = rowMap([
        [{ col: 4, row: 0 }, FLAT],
        [{ col: 3, row: 0 }, FLAT],
        [{ col: 2, row: 0 }, FLAT],
        [{ col: 1, row: 0 }, FLAT],
        [{ col: 0, row: 0 }, FLAT],
        [{ col: 4, row: 1 }, FLAT],
        [{ col: 3, row: 1 }, FLAT],
        [{ col: 2, row: 1 }, FOREST],
        [{ col: 1, row: 1 }, FLAT],
        [{ col: 0, row: 1 }, FLAT],
      ])
      expect(caravanPostOf(treed.cells, treed.tiles, sites, market)).toEqual({ col: 3, row: 0 })
      // 候选 (3,0)/(4,0)/(5,0) 都是树：一格空地都没有，取走得到又最近的 (3,0)
      const both = make({ 3: FOREST, 4: FOREST, 5: FOREST })
      expect(caravanPostOf(both.cells, both.tiles, sites, market)).toEqual({ col: 3, row: 0 })
    }
  })

  it('商队出现点可达性与兜底：隔树墙走不到的不算，全不可达也立旗按空地 / 远近兜底，同距取行序在前', () => {
    {
      // 市场 (4,0)，(5,0) 的树墙把 (6,0)/(7,0) 封在市场走不到的一侧；(2,0) 是田不当候选
      const market: TileCoord = { col: 4, row: 0 }
      const sites = [{ coord: market }]
      const fields = [{ col: 2, row: 0 }]
      const make = (left: TileInfo) =>
        rowMap(
          Array.from({ length: 8 }, (_, col) => [
            { col, row: 0 },
            col === 5 ? FOREST : col === 1 ? left : FLAT,
          ] as const),
        )
      // 走不到的 (6,0) 离市场最近，也要让位给走得到的 (1,0)
      const flat = make(FLAT)
      expect(caravanPostOf(flat.cells, flat.tiles, sites, market, fields)).toEqual({ col: 1, row: 0 })
      // 左边只剩树格 (1,0)（它的树把 (0,0) 也封了）：走得到的树格照样赢过近处走不到的空地
      const treed = make(FOREST)
      expect(caravanPostOf(treed.cells, treed.tiles, sites, market, fields)).toEqual({ col: 1, row: 0 })
    }
    {
      // (3,0)/(5,0) 两道树墙把两侧都封死；(6,0) 也是树，兜底时输给同距的空地 (2,0)
      const { tiles, cells } = rowMap(
        Array.from({ length: 8 }, (_, col) => [
          { col, row: 0 },
          col === 3 || col === 5 || col === 6 ? FOREST : FLAT,
        ] as const),
      )
      const market: TileCoord = { col: 4, row: 0 }
      expect(caravanPostOf(cells, tiles, [{ coord: market }], market)).toEqual({ col: 2, row: 0 })
    }
    {
      const market: TileCoord = { col: 2, row: 0 }
      // (0,0) 与 (4,0) 离 (2,0) 一样远：cells 倒着给，先登记的赢
      const { tiles, cells } = rowMap([
        [{ col: 4, row: 0 }, FLAT],
        [{ col: 3, row: 0 }, FLAT],
        [{ col: 2, row: 0 }, FLAT],
        [{ col: 1, row: 0 }, FLAT],
        [{ col: 0, row: 0 }, FLAT],
      ])
      expect(caravanPostOf(cells, tiles, [{ coord: market }], market)).toEqual({ col: 4, row: 0 })
      // 两个候选都淹在水里：没有出现点
      const flooded = rowMap([
        [{ col: 4, row: 0 }, LAKE],
        [{ col: 3, row: 0 }, FLAT],
        [{ col: 2, row: 0 }, FLAT],
        [{ col: 1, row: 0 }, FLAT],
        [{ col: 0, row: 0 }, LAKE],
      ])
      expect(caravanPostOf(flooded.cells, flooded.tiles, [{ coord: market }], market)).toBeNull()
    }
  })

})
