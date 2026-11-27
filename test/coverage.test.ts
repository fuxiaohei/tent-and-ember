import { describe, expect, it } from 'vitest'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { coverageCells } from '@src/game/core/hex/coverage'
import type { TileMap } from '@src/game/core/hex/tiles'

/** 只按格位置判内外的地图；没有地面元素，去掉元素是空操作 */
function tilesWhere(inside: (coord: TileCoord) => boolean): TileMap {
  const map: TileMap = {
    get: (coord) => ({ inside: inside(coord), terrain: 'flat' }),
    withoutElement: () => map,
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
