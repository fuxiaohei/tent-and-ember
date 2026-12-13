import { describe, expect, it } from 'vitest'
import { neighbors, tileKey, type TileCoord } from '@src/game/core/hex/coords'
import { hasPath, isWalkable, shortestWalk } from '@src/game/core/hex/reach'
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
    withElement: () => map,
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
  it('空地上走得到、同一格也算；一列林子挡路，留个缺口就通', () => {
    expect(hasPath({ col: 0, row: 0 }, { col: 5, row: 5 }, tilesBlockedAt([]))).toBe(true)
    expect(hasPath({ col: 2, row: 2 }, { col: 2, row: 2 }, tilesBlockedAt([]))).toBe(true)

    // 一列林子把地图截成两半就走不过去，绕开那一列又能走
    const wall = Array.from({ length: 40 }, (_, index) => ({ col: 3, row: index - 20 }))
    expect(hasPath({ col: 0, row: 0 }, { col: 6, row: 0 }, tilesBlockedAt(wall))).toBe(false)
    // 墙上留一个缺口，路就通了
    const gap = wall.filter((cell) => cell.row !== 0)
    expect(hasPath({ col: 0, row: 0 }, { col: 6, row: 0 }, tilesBlockedAt(gap))).toBe(true)
  })

  it('水面、石滩与矿点一样过不去；最短路线含起点与终点，走不到交回空', () => {
    const wall = Array.from({ length: 40 }, (_, index) => ({ col: 3, row: index - 20 }))
    expect(hasPath({ col: 0, row: 0 }, { col: 6, row: 0 }, tilesBlockedAt(wall, LAKE))).toBe(false)
    expect(
      hasPath(
        { col: 0, row: 0 },
        { col: 6, row: 0 },
        tilesBlockedAt(wall, { inside: true, terrain: 'rocky', element: 'many-stones' }),
      ),
    ).toBe(false)
    // 矿点（黏土 / 铁矿石）与石头同待遇：路要绕
    expect(
      hasPath(
        { col: 0, row: 0 },
        { col: 6, row: 0 },
        tilesBlockedAt(wall, { inside: true, terrain: 'flat', element: 'clay' }),
      ),
    ).toBe(false)
    expect(
      hasPath(
        { col: 0, row: 0 },
        { col: 6, row: 0 },
        tilesBlockedAt(wall, { inside: true, terrain: 'rocky', element: 'iron-ore' }),
      ),
    ).toBe(false)

    // 最短路线：每一步都相邻；走不到交回空，同格交回一格
    const tiles = tilesBlockedAt([])
    const path = shortestWalk({ col: 0, row: 0 }, [{ col: 3, row: 0 }], tiles)
    expect(path).toHaveLength(4)
    expect(path[0]).toEqual({ col: 0, row: 0 })
    expect(path.at(-1)).toEqual({ col: 3, row: 0 })
    for (let index = 1; index < path.length; index++) {
      expect(neighbors(path[index - 1]!.col, path[index - 1]!.row)).toContainEqual(path[index])
    }

    expect(shortestWalk({ col: 1, row: 1 }, [{ col: 1, row: 1 }], tiles)).toEqual([
      { col: 1, row: 1 },
    ])

    const shortestWall = Array.from({ length: 40 }, (_, index) => ({ col: 3, row: index - 20 }))
    expect(shortestWalk({ col: 0, row: 0 }, [{ col: 6, row: 0 }], tilesBlockedAt(shortestWall))).toEqual([])
    // 缺口不在直线上：路线绕到第 2 行再回来，比直线长
    const shortestGap = shortestWall.filter((cell) => cell.row !== 2)
    const through = shortestWalk(
      { col: 0, row: 0 },
      [{ col: 6, row: 0 }],
      tilesBlockedAt(shortestGap),
    )
    expect(through.at(-1)).toEqual({ col: 6, row: 0 })
    expect(through.length).toBeGreaterThan(7)
    expect(through.some((cell) => cell.row === 2)).toBe(true)
  })

  it('只有地块内的空地算走得过去', () => {
    expect(isWalkable(FLAT)).toBe(true)
    expect(isWalkable(FOREST)).toBe(false)
    expect(isWalkable(LAKE)).toBe(false)
    expect(isWalkable({ inside: true, terrain: 'flat', element: 'clay' })).toBe(false)
    expect(isWalkable({ inside: true, terrain: 'rocky', element: 'iron-ore' })).toBe(false)
    expect(isWalkable({ inside: false, terrain: 'flat' })).toBe(false)
    expect(isWalkable(undefined)).toBe(false)
  })
})
