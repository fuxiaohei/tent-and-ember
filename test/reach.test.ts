import { describe, expect, it } from 'vitest'
import { tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { hasPath, isWalkable } from '@src/game/core/hex/reach'
import type { TileInfo, TileMap } from '@src/game/core/hex/tiles'

const FLAT: TileInfo = { inside: true, terrain: 'flat' }
const FOREST: TileInfo = { inside: true, terrain: 'forest', element: 'dense-forest' }
const LAKE: TileInfo = { inside: true, terrain: 'lake' }

/** 一张方方正正的空地小图，`blocked` 里的几格换成给的那一种；图外当作不存在 */
function tilesBlockedAt(
  blocked: readonly TileCoord[],
  tile: TileInfo = FOREST,
  size = 20,
): TileMap {
  const keys = new Set(blocked.map(tileKey))
  const map: TileMap = {
    get: (coord) => {
      if (Math.abs(coord.col) >= size || Math.abs(coord.row) >= size) return undefined
      return keys.has(tileKey(coord)) ? tile : FLAT
    },
    withoutElement: (coord) =>
      keys.has(tileKey(coord))
        ? tilesBlockedAt(
            blocked.filter((cell) => cell.col !== coord.col || cell.row !== coord.row),
            tile,
            size,
          )
        : map,
  }
  return map
}

describe('可达性', () => {
  it('空地上走得到；同一格算走得到', () => {
    expect(hasPath({ col: 0, row: 0 }, { col: 5, row: 5 }, tilesBlockedAt([]))).toBe(true)
    expect(hasPath({ col: 2, row: 2 }, { col: 2, row: 2 }, tilesBlockedAt([]))).toBe(true)
  })

  it('一列林子把地图截成两半就走不过去，绕开那一列又能走', () => {
    const wall = Array.from({ length: 40 }, (_, index) => ({ col: 3, row: index - 20 }))
    expect(hasPath({ col: 0, row: 0 }, { col: 6, row: 0 }, tilesBlockedAt(wall))).toBe(false)
    // 墙上留一个缺口，路就通了
    const gap = wall.filter((cell) => cell.row !== 0)
    expect(hasPath({ col: 0, row: 0 }, { col: 6, row: 0 }, tilesBlockedAt(gap))).toBe(true)
  })

  it('水面和石滩一样过不去', () => {
    const wall = Array.from({ length: 40 }, (_, index) => ({ col: 3, row: index - 20 }))
    expect(hasPath({ col: 0, row: 0 }, { col: 6, row: 0 }, tilesBlockedAt(wall, LAKE))).toBe(false)
    expect(
      hasPath(
        { col: 0, row: 0 },
        { col: 6, row: 0 },
        tilesBlockedAt(wall, { inside: true, terrain: 'rocky', element: 'many-stones' }),
      ),
    ).toBe(false)
  })

  it('只有地块内的空地算走得过去', () => {
    expect(isWalkable(FLAT)).toBe(true)
    expect(isWalkable(FOREST)).toBe(false)
    expect(isWalkable(LAKE)).toBe(false)
    expect(isWalkable({ inside: false, terrain: 'flat' })).toBe(false)
    expect(isWalkable(undefined)).toBe(false)
  })
})
