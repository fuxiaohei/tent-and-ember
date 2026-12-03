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
  }
  return { tiles, cells: entries.map(([coord]) => coord) }
}

/** cols 0..count-1 的一整行平地；单行格子的中心距只看列差 */
function plainRow(count: number): { tiles: TileMap; cells: readonly TileCoord[] } {
  return rowMap(Array.from({ length: count }, (_, col) => [{ col, row: 0 }, FLAT] as const))
}

describe('商队出现点挑格', () => {
  it('取离市场最近的贴边格，贴着工地的格与田格不算候选', () => {
    const { tiles, cells } = plainRow(6)
    const market: TileCoord = { col: 1, row: 0 }
    // 市场在 (1,0)：(0,0) 与 (2,0) 贴着工地出局，最近的候选是两列外的 (3,0)
    expect(caravanPostOf(cells, tiles, [{ coord: market }], market)).toEqual({ col: 3, row: 0 })
    // (3,0) 是田：田格也出局，最近候选退到 (4,0)
    expect(caravanPostOf(cells, tiles, [{ coord: market }], market, [{ col: 3, row: 0 }])).toEqual({
      col: 4,
      row: 0,
    })
  })

  it('水面格跳过；空地优先于更近的树格，都带元素才退回按远近', () => {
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
    // (3,0) 是树：宁远也要空地，取 (4,0)
    const treed = make({ 3: FOREST })
    expect(caravanPostOf(treed.cells, treed.tiles, sites, market)).toEqual({ col: 4, row: 0 })
    // 候选 (3,0)/(4,0)/(5,0) 都是树：一格空地都没有，退回按远近，取 (3,0)
    const both = make({ 3: FOREST, 4: FOREST, 5: FOREST })
    expect(caravanPostOf(both.cells, both.tiles, sites, market)).toEqual({ col: 3, row: 0 })
  })

  it('同距取 cells 行序在前的；没有候选回 null', () => {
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
  })
})
