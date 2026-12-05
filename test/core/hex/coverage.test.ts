import { describe, expect, it } from 'vitest'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { accessTileOf, coverageCells } from '@src/game/core/hex/coverage'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

/** 只按格位置判内外的地图；没有地面元素，去掉元素是空操作 */
function tilesWhere(inside: (coord: TileCoord) => boolean): TileMap {
  const map: TileMap = {
    get: (coord) => ({ inside: inside(coord), terrain: 'flat' }),
    withoutElement: () => map,
    withElement: () => map,
  }
  return map
}

const open = tilesWhere(() => true)
const keysOf = (cells: readonly TileCoord[]): string[] => cells.map(tileKey)

describe('服务范围', () => {
  it('半径 2 是 19 格，半径 0 只有脚下这一格', () => {
    expect(coverageCells({ col: 5, row: 5 }, 2, open)).toHaveLength(19)
    expect(coverageCells({ col: 5, row: 5 }, 0, open)).toEqual([{ col: 5, row: 5 }])
  })

  it('范围止于地块边缘：海面那几格不算，岸上缺一角', () => {
    const coast = tilesWhere((coord) => coord.col <= 5)
    const keys = keysOf(coverageCells({ col: 5, row: 5 }, 2, coast))
    expect(keys).toContain('5,5')
    expect(keys).toContain('4,5')
    expect(keys).not.toContain('6,5')
    expect(keys).not.toContain('6,6')
    expect(keys.length).toBeLessThan(19)
  })
})

describe('落脚格', () => {
  const LAKE: TileInfo = { inside: true, terrain: 'lake' }
  const FLAT: TileInfo = { inside: true, terrain: 'flat' }

  /** 中间一格湖，`land` 里列出的邻格是陆地，其余全是水 */
  function pond(land: readonly TileCoord[]): TileMap {
    const dry = new Set(land.map(tileKey))
    return {
      get: (coord) => (dry.has(tileKey(coord)) ? FLAT : LAKE),
      withoutElement: () => {
        throw new Error('落脚格只看地形')
      },
      withElement: () => {
        throw new Error('落脚格只看地形')
      },
    }
  }

  it('渔场用最近的陆地格：并列时按 row、再按 col', () => {
    const center: TileCoord = { col: 5, row: 5 }
    expect(accessTileOf(center, 'fishery', pond([{ col: 6, row: 5 }, { col: 4, row: 5 }]))).toEqual({
      col: 4,
      row: 5,
    })
    expect(accessTileOf(center, 'fishery', pond([{ col: 6, row: 5 }]))).toEqual({ col: 6, row: 5 })
    // 四周全是水：退回自己那一格
    expect(accessTileOf(center, 'fishery', pond([]))).toEqual(center)
  })

  it('陆上建筑就站自己那一格', () => {
    const at: TileCoord = { col: 2, row: 3 }
    expect(accessTileOf(at, 'lumber-camp', pond([{ col: 2, row: 3 }]))).toEqual(at)
  })
})
